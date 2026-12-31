// The driver's side at phone width, walked in the order a driver uses it, in both languages and both
// themes. Every screen is measured as well as photographed: the measurements are what fail the run,
// the photographs are what a person reads.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const MAILHOG = process.env.MAILHOG_URL ?? 'http://localhost:8025';
const SHOTS = process.env.SHOTS_DIR ?? 'shots';
const TS = Date.now();
const PASS = 'Password123!';
const PHONE = { width: 390, height: 844 };
const PICKUP = { lat: 30.0444, lng: 31.2357 };
const DEST = { lat: 30.0626, lng: 31.2497 };

mkdirSync(SHOTS, { recursive: true });

const problems = [];
const passed = [];
const note = (m) => { console.log('PASS ' + m); passed.push(m); };
const problem = (m) => { console.log('FAIL ' + m); problems.push(m); };
const expect = (cond, m) => { if (cond) note(m); else problem(m); return cond; };

const TEXT = {
  en: { start: 'Start trip', complete: 'Complete trip', goOnline: 'Go online' },
  ar: { start: 'ابدأ الرحلة', complete: 'أنهِ الرحلة', goOnline: 'اتصل الآن' },
};

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: res.status, json, text };
}

async function otpFor(email) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILHOG}/api/v2/messages?limit=50`);
    const data = await res.json();
    const msg = data.items.find((m) => `${m.To[0].Mailbox}@${m.To[0].Domain}` === email);
    if (msg) {
      let body = msg.Content.Body ?? '';
      const cte = (msg.Content.Headers['Content-Transfer-Encoding']?.[0] ?? '').toLowerCase();
      if (cte === 'base64') body = Buffer.from(body.replace(/[\r\n]/g, ''), 'base64').toString('utf8');
      else body = body.replace(/=\r?\n/g, '');
      const m = body.match(/id="otp-code">(\d{6})</) ?? body.match(/<td[^>]*>(\d{6})<\/td>/) ?? body.match(/<h1>(\d{6})<\/h1>/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`no OTP mail for ${email}`);
}

async function registerAndVerify(name, email, role) {
  for (let i = 0; i < 12; i++) {
    const res = await api('/api/auth/register', { method: 'POST', body: { name, email, phone: '01000000000', password: PASS, role } });
    if (res.status < 400) break;
    if (i === 11) throw new Error(`register ${role}: ${res.status} ${res.text.slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  const otp = await otpFor(email);
  const verify = await api('/api/auth/verify-email', { method: 'POST', body: { email, otp } });
  if (verify.status >= 400) throw new Error(`verify ${email}: ${verify.status}`);
}

async function loginToken(email) {
  for (let i = 0; i < 6; i++) {
    const res = await api('/api/auth/login', { method: 'POST', body: { email, password: PASS } });
    if (res.json?.data?.accessToken) return { token: res.json.data.accessToken, id: res.json.data.userId };
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`login ${email}`);
}

const driverEmail = `phone_driver_${TS}@e2e.test`;
const riderEmail = `phone_rider_${TS}@e2e.test`;
await registerAndVerify('Phone Driver', driverEmail, 'DRIVER');
await registerAndVerify('Phone Rider', riderEmail, 'RIDER');
const driverAuth = await loginToken(driverEmail);
const riderAuth = await loginToken(riderEmail);

const profile = await api('/api/drivers', {
  method: 'POST',
  token: driverAuth.token,
  body: {
    licenseNumber: `PH-LIC-${TS}`,
    vehicle: { vehicleType: 'STANDARD', plateNumber: `PH-${String(TS).slice(-4)}`, make: 'Toyota', model: 'Corolla', color: 'White', year: 2021 },
  },
});
if (profile.status >= 400) throw new Error(`driver profile: ${profile.status} ${profile.text.slice(0, 200)}`);

async function goOnline() {
  await api('/api/drivers/me/online', { method: 'PUT', token: driverAuth.token });
  await api('/api/location/update', {
    method: 'POST',
    token: driverAuth.token,
    body: { driverId: driverAuth.id, latitude: PICKUP.lat, longitude: PICKUP.lng },
  });
  // Dispatch reads the location index, which lags the update by a beat: a ride requested in the same
  // breath reaches no driver at all and then blocks the next attempt as an active ride.
  await new Promise((r) => setTimeout(r, 3000));
}

/** Dispatch reads the location index, so wait until this driver is actually in it. */
async function waitForDispatchable(driverId, timeoutMs = 40000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await api('/api/location/nearby', {
      method: 'POST',
      token: riderAuth.token,
      body: { latitude: PICKUP.lat, longitude: PICKUP.lng, radiusKm: 5 },
    });
    const ids = (res.json?.data ?? []).map((d) => d.driverId ?? d.id);
    if (ids.includes(driverId)) return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

async function requestRide() {
  const res = await api('/api/rides/request', {
    method: 'POST',
    token: riderAuth.token,
    body: { pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, dropoffLat: DEST.lat, dropoffLng: DEST.lng, vehicleType: 'STANDARD', searchRadiusKm: 10 },
  });
  if (res.status >= 400) throw new Error(`ride request: ${res.status} ${res.text.slice(0, 300)}`);
  return res.json.data;
}

const browser = await chromium.launch();

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#email', { timeout: 30000 });
  await page.fill('#email', driverEmail);
  await page.fill('#password', PASS);
  await page.click('button.submit');
  await page.waitForSelector('.bottom-nav', { timeout: 30000 });
}

/** Everything measurable about one screen at phone width. */
async function measure(page, label) {
  const m = await page.evaluate(() => {
    const vw = window.innerWidth;
    const doc = document.documentElement;
    const wide = [];
    const small = [];
    const clipped = [];
    // The map is a third-party widget: its tiles are larger than the viewport on purpose and its zoom
    // and attribution controls are Leaflet's, not ours. Its labels are map data, not interface text.
    const inMap = (el) => !!(el.closest('.map-host') || el.classList.contains('leaflet-container'));
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      if (inMap(el)) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const text = (el.textContent ?? '').trim();
      if ((r.right > vw + 1 || r.left < -1) && el.children.length === 0) {
        wide.push(`${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ')[0]} "${text.slice(0, 24)}" ${Math.round(r.left)}..${Math.round(r.right)}`);
      }
      if (/^(BUTTON|A)$/.test(el.tagName) && text.length > 0 && (r.height < 32 || r.width < 32)) {
        small.push(`${el.tagName.toLowerCase()} "${text.slice(0, 20)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      if (el.children.length === 0 && text.length > 0 && style.overflow !== 'visible') {
        if (el.scrollWidth > el.clientWidth + 1) clipped.push(`"${text.slice(0, 24)}" ${el.scrollWidth}>${el.clientWidth}`);
      }
    }
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      dir: doc.getAttribute('dir'),
      theme: doc.getAttribute('data-theme'),
      wide: wide.slice(0, 6),
      small: small.slice(0, 6),
      clipped: clipped.slice(0, 6),
      text: (() => {
        const copy = document.body.cloneNode(true);
        copy.querySelectorAll('.map-host').forEach((n) => n.remove());
        return copy.innerText.slice(0, 4000);
      })(),
      // The app's own chrome, without the things that are not a label in the interface's language: a
      // pickup address can legitimately come back from the geocoder in Arabic on an English screen,
      // and the language button says "ع" on an English screen because that is how it offers Arabic.
      uiText: (() => {
        const copy = document.body.cloneNode(true);
        copy.querySelectorAll('.map-host, [data-testid=req-pickup-address], [data-testid=req-dropoff-address], [data-testid=req-rider-name], [data-testid=driver-name], [data-testid=driver-car], [data-testid=toast-stack], [data-testid=lang-toggle]').forEach((n) => n.remove());
        return copy.innerText.slice(0, 4000);
      })(),
    };
  });
  expect(m.scrollWidth <= m.clientWidth + 1, `${label}: no horizontal scroll (${m.scrollWidth}/${m.clientWidth})`);
  expect(m.wide.length === 0, `${label}: nothing sticks out of the phone width${m.wide.length ? ` (${m.wide.join(' | ')})` : ''}`);
  expect(m.small.length === 0, `${label}: every control is at least 32px${m.small.length ? ` (${m.small.join(' | ')})` : ''}`);
  expect(m.clipped.length === 0, `${label}: no text is cut off${m.clipped.length ? ` (${m.clipped.join(' | ')})` : ''}`);
  return m;
}

for (const lang of ['en', 'ar']) {
  for (const theme of ['light', 'dark']) {
    const tag = `${lang}-${theme}`;
    const context = await browser.newContext({
      viewport: PHONE,
      locale: lang === 'ar' ? 'ar-EG' : 'en-US',
      geolocation: { latitude: PICKUP.lat, longitude: PICKUP.lng },
      permissions: ['geolocation'],
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => problem(`${tag}: page error ${e.message}`));
    await page.addInitScript(([l, th]) => {
      localStorage.setItem('rh.lang', l);
      localStorage.setItem('rh.theme', th);
    }, [lang, theme]);
    await login(page);

    // Start the shift the way a driver does: Go online, confirm the phone's position, Go online again.
    // Going online through the API instead leaves the app without a location of its own, and the app
    // deliberately stays off duty in that case rather than pinging a point it made up - so no offer
    // would ever reach the screen.
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=go-online]', { timeout: 40000 });
    await page.click('[data-testid=go-online]');
    await page.waitForSelector('[data-testid=driver-need-location]', { timeout: 15000 }).catch(() => {});
    await page.click('[data-testid=driver-locate]');
    await page.waitForSelector('[data-testid=loc-yes]', { timeout: 20000 });
    await page.click('[data-testid=loc-yes]');
    await page.click('[data-testid=go-online]');
    await page.waitForSelector('.pill', { timeout: 30000 });
    const dispatchable = await waitForDispatchable(driverAuth.id);
    expect(dispatchable, `${tag}: the driver is in the dispatch index before a ride is asked for`);
    let ride = await requestRide();

    let offered = true;
    try {
      await page.waitForSelector('[data-testid=accept-request]', { timeout: 40000 });
    } catch {
      offered = false;
    }
    if (!offered) {
      await api(`/api/rides/${ride.id}/cancel`, { method: 'PUT', token: riderAuth.token, body: { cancelledBy: 'RIDER', reason: 'no offer' } });
      ride = await requestRide();
      await page.reload({ waitUntil: 'domcontentloaded' });
      try {
        await page.waitForSelector('[data-testid=accept-request]', { timeout: 40000 });
        offered = true;
      } catch {
        offered = false;
      }
    }
    if (!offered) {
      const pending = await api(`/api/rides/driver/${driverAuth.id}/pending`, { token: driverAuth.token });
      const rideState = await api(`/api/rides/${ride.id}`, { token: riderAuth.token });
      console.log(`DIAG ${tag}: pending=${pending.status} ${pending.text.slice(0, 200)} ride=${rideState.status} ${rideState.text.slice(0, 200)}`);
    }
    expect(offered, `${tag}: the offer reaches the driver's screen`);
    if (!offered) {
      await api(`/api/rides/${ride.id}/cancel`, { method: 'PUT', token: riderAuth.token, body: { cancelledBy: 'RIDER', reason: 'no offer' } });
      await context.close();
      continue;
    }
    const offer = await measure(page, `${tag}: offer sheet`);
    expect(offer.dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${tag}: the offer sheet is laid out in the right direction (${offer.dir})`);
    expect(offer.theme === theme, `${tag}: the offer sheet uses the chosen theme (${offer.theme})`);
    if (lang === 'en') {
      const arabic = offer.uiText.match(/[\u0600-\u06FF][^\n]{0,30}/);
      expect(!arabic, `${tag}: the English offer sheet carries no Arabic in its own labels${arabic ? ` (found "${arabic[0]}")` : ''}`);
    } else {
      expect(/[\u0600-\u06FF]/.test(offer.text), `${tag}: the Arabic offer sheet is in Arabic`);
    }
    await page.screenshot({ path: `${SHOTS}/driver-phone-${tag}-01-offer.png` });

    await page.click('[data-testid=accept-request]');
    let accepted = true;
    try {
      await page.waitForFunction((start) => document.body.innerText.includes(start), TEXT[lang].start, { timeout: 30000 });
    } catch {
      accepted = false;
    }
    expect(accepted, `${tag}: accepting moves the driver to the trip screen`);
    await measure(page, `${tag}: accepted trip`);
    await page.screenshot({ path: `${SHOTS}/driver-phone-${tag}-02-accepted.png` });

    await page.click(`button:has-text("${TEXT[lang].start}")`);
    let started = true;
    try {
      await page.waitForFunction((done) => document.body.innerText.includes(done), TEXT[lang].complete, { timeout: 30000 });
    } catch {
      started = false;
    }
    expect(started, `${tag}: starting the trip offers Complete trip`);
    await measure(page, `${tag}: trip in progress`);
    await page.screenshot({ path: `${SHOTS}/driver-phone-${tag}-03-in-progress.png` });

    await page.click(`button:has-text("${TEXT[lang].complete}")`);
    await page.waitForTimeout(2500);
    await measure(page, `${tag}: trip completed`);
    await page.screenshot({ path: `${SHOTS}/driver-phone-${tag}-04-completed.png` });

    await page.goto(`${BASE}/earnings`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=earnings-loading]', { state: 'detached', timeout: 40000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const earnings = await measure(page, `${tag}: earnings`);
    if (lang === 'ar') {
      expect(!/[\u0660-\u0669]/.test(earnings.text), `${tag}: the Arabic earnings page uses Latin digits`);
    }
    await page.screenshot({ path: `${SHOTS}/driver-phone-${tag}-05-earnings.png`, fullPage: true });

    await page.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ride-card, .empty, [data-testid=history-error]', { timeout: 40000 }).catch(() => {});
    await measure(page, `${tag}: trips`);
    await page.screenshot({ path: `${SHOTS}/driver-phone-${tag}-06-trips.png` });

    await page.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    await measure(page, `${tag}: profile`);
    await page.screenshot({ path: `${SHOTS}/driver-phone-${tag}-07-profile.png`, fullPage: true });

    await page.click('[data-testid=go-offline]').catch(() => {});
    await context.close();
    await api('/api/drivers/me/offline', { method: 'PUT', token: driverAuth.token });
    await api(`/api/location/${driverAuth.id}`, { method: 'DELETE', token: driverAuth.token });
    void ride;
  }
}

await browser.close();
console.log(`\ndriver phone checks: ${passed.length} passed, ${problems.length} failed`);
if (problems.length) {
  console.log(problems.map((p) => '  FAIL ' + p).join('\n'));
  process.exit(1);
}
