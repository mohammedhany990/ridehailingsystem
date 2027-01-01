// Navigation waits on the load event and then on the element the next assertion reads. Never on
// networkidle: the app holds a live notification socket and polls it, so the page can legitimately
// never be idle, and waiting for idle turns a working screen into a 30-second timeout.
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';

// A screen can render its boxes before the data that fills them arrives, so a read taken the moment a
// selector exists can legitimately see an empty string or a zero count. Every read of fetched data
// waits for the data to have settled, or for the screen to say itself empty, before it asserts.
async function settled(page, fn, what, timeout = 30000) {
  try {
    await page.waitForFunction(fn, null, { timeout });
  } catch {
    throw new Error(`the screen never settled: ${what}`);
  }
}
import { mkdirSync } from 'fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const MAILHOG = process.env.MAILHOG_URL ?? 'http://localhost:8025';
const SHOTS = process.env.SHOTS_DIR ?? 'shots';
const TS = Date.now();
const PASS = 'Password123!';
const RIDER = { name: 'Journey Rider', email: `jr_${TS}@e2e.test`, phone: '+201000000001' };
const DRIVER = { name: 'Journey Driver', email: `jd_${TS}@e2e.test`, phone: '+201000000002' };
const CAIRO = { latitude: 30.0444, longitude: 31.2357 };
// Seeded by auth-service's DevAdminSeeder (dev profile) from ADMIN_SEED_PASSWORD in the e2e stack.
// The console had only ever been walked against the mock backend, so this is its first real sign-in.
const ADMIN = {
  email: process.env.ADMIN_SEED_EMAIL ?? 'admin@ryde.local',
  password: process.env.ADMIN_SEED_PASSWORD ?? 'Ryde-E2E-Admin-2026!',
  next: 'Ryde-Ops-2026!',
};

mkdirSync(SHOTS, { recursive: true });

const problems = [];
const passed = [];
const note = (m) => { console.log('PASS ' + m); passed.push(m); };
const problem = (m) => { console.log('FAIL ' + m); problems.push(m); };
const expect = (cond, m) => { if (cond) note(m); else problem(m); return cond; };

let expectNoDriver = false;
let paidSeed = false;
// True only for the restart section, while the journey itself has notification-service down. That
// section asserts one thing: the rider's screen recovers on its own once the service is back. The wire
// during an outage the journey asked for is not evidence of a defect, so HTTP status is not asserted
// there. Every other section of the journey keeps the rule below in full.
let restartSection = false;
// When the rider's page last got a 503 from the notification service. This is a measurement, not a rule:
// the restart section records how long the gateway keeps handing out the instance it replaced, and the
// settle at the end of the section is derived from it.
let lastNotifyFailureAt = 0;

function watch(page, label) {
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('/api/maps/') || u.includes('/api/pricing/estimate') || r.status() >= 400) {
      r.text().then((t) => console.log(`NET ${label} ${r.status()} ${r.request().method()} ${u} ${t.slice(0, 160).replace(/\s+/g, ' ')}`)).catch(() => {});
    }
    if (r.status() === 503 && /\/api\/notifications/.test(u)) lastNotifyFailureAt = Date.now();
    if (!restartSection && u.includes('/api/') && r.status() >= 500
      && !(expectNoDriver && u.includes('/api/rides/request'))) problem(`${label}: HTTP ${r.status()} ${r.request().method()} ${u}`);
  });
  page.on('pageerror', (e) => problem(`${label}: page error ${e.message}`));
  // A map asked to draw a point it does not have throws and draws nothing. It reached the console 18
  // times in one ride and no assertion noticed, so the console is asserted here, once per page.
  let mapPointErrors = 0;
  page.on('console', (m) => {
    if (!/Invalid LatLng object/.test(m.text())) return;
    mapPointErrors += 1;
    if (mapPointErrors === 1) problem(`${label}: the map was asked to draw a point it does not have (Invalid LatLng object)`);
  });
}

async function shot(page, name) {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

// The earnings page is taller than the journey's 800px viewport, and its trip row sits under the
// fixed bottom nav at that height, so a proof shot of it has to be taken on a taller viewport or the
// row is cut and cannot be read. The viewport is restored afterwards so nothing else changes.
async function tallShot(page, name, height = 1200) {
  const before = page.viewportSize();
  await page.setViewportSize({ width: before.width, height });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  await page.setViewportSize(before);
  await page.waitForTimeout(200);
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
  throw new Error('no OTP mail for ' + email);
}

function rawMailText(raw) {
  const trimmed = (raw ?? '').trim();
  if (/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed) && trimmed.length % 4 === 0 && trimmed.length > 40) {
    try {
      return Buffer.from(trimmed.replace(/[\r\n]/g, ''), 'base64').toString('utf8');
    } catch {
      /* not base64 */
    }
  }
  return trimmed.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
}

async function mailFor(predicate, tries = 25) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(`${MAILHOG}/api/v2/messages?limit=100`);
    const data = await res.json();
    const msg = data.items.find(predicate);
    if (msg) return msg;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

async function register(page, user, role, tag) {
  await page.goto(`${BASE}/register`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.role-switch', { timeout: 30000 });
  await page.click(role === 'DRIVER' ? 'text=I want to drive' : 'text=I want a ride');
  await page.fill('#name', user.name);
  await page.fill('#email', user.email);
  await page.fill('#phone', user.phone);
  await page.fill('#password', PASS);
  await shot(page, `${tag}-01-register-form`);
  await page.click('button.submit');
  await page.waitForURL(/\/verify/, { timeout: 30000 });
  expect(true, `${tag}: register through :8080 reaches verify page`);
  const otp = await otpFor(user.email);
  await page.fill('#otp', otp);
  await shot(page, `${tag}-02-verify`);
  await page.click('button.submit');
  await page.waitForTimeout(2500);
  if (/\/login/.test(page.url()) || /\/verify/.test(page.url())) {
    await login(page, user, tag);
  }
  await page.waitForSelector('.bottom-nav', { timeout: 30000 });
  expect(true, `${tag}: verified and signed in (shell visible)`);
}

async function login(page, user, tag) {
  if (!/\/login/.test(page.url())) await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#email', { timeout: 30000 });
  await page.fill('#email', user.email);
  await page.fill('#password', PASS);
  await page.click('button.submit');
  await page.waitForSelector('.bottom-nav', { timeout: 30000 });
}

async function noHScroll(page, label) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(r.sw <= r.cw + 1, `${label}: no horizontal scroll (${r.sw}/${r.cw})`);
}

async function noOverlapWithNav(page, selector, label) {
  const r = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const nav = document.querySelector('.bottom-nav');
    if (!el || !nav) return null;
    return { bottom: el.getBoundingClientRect().bottom, navTop: nav.getBoundingClientRect().top };
  }, selector);
  if (!r) { problem(`${label}: ${selector} or nav missing`); return; }
  expect(r.bottom <= r.navTop + 1, `${label}: ${selector} bottom ${Math.round(r.bottom)} above tab bar ${Math.round(r.navTop)}`);
}

async function driverSetup(p, type = 'STANDARD', tag = Date.now()) {
  await p.waitForSelector('#lic');
  await p.fill('#lic', 'DL-' + tag);
  await p.click(`[data-vehicle=${type}]`);
  await p.fill('#plate', 'PL-' + tag);
  await p.fill('#make', 'Toyota');
  await p.fill('#model', 'Corolla');
  await p.selectOption('#color', 'white');
  await p.click('button:has-text("Continue")');
}

async function riderPickVehicle(p, type = 'STANDARD', { expectFare = true } = {}) {
  await p.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 60000 });
  await p.click(`[data-vehicle=${type}]`);
  await p.waitForFunction(() => { const b = document.querySelector('[data-testid=vehicle-continue]'); return b && !b.disabled; }, null, { timeout: 60000 });
  await p.click('[data-testid=vehicle-continue]');
  // The failure path deliberately holds the fares open, so it asks for the sheet without waiting for a
  // price to land; every other caller still requires one.
  if (expectFare) await p.waitForFunction(() => document.querySelectorAll('.tier-price strong').length >= 1, null, { timeout: 60000 });
}

async function tapTargets(page, selector, label, min = 36) {
  const small = await page.evaluate(([sel, m]) => [...document.querySelectorAll(sel)]
    .map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && (b.width < m || b.height < m)).length, [selector, min]);
  expect(small === 0, `${label}: ${selector} tap targets >= ${min}px`);
}

const browser = await chromium.launch();
const mk = (viewport, geo = CAIRO) => browser.newContext({ viewport, geolocation: geo, permissions: ['geolocation'] });

try {
  const riderCtx = await mk({ width: 1440, height: 800 });
  const rider = await riderCtx.newPage();
  watch(rider, 'rider');
  // Socket diagnostics, attached before the rider's first navigation: a listener added after the page
  // has connected sees nothing, because the socket is already open. The /ws/ request log names the
  // SockJS transport, which frames alone do not: sockjs falls back from websocket to xhr-streaming
  // without saying so, and the two fail in different ways.
  const socketFrames = [];
  const consoleLines = [];
  const socketLog = [];
  const sockT0 = Date.now();
  const mark = (what, extra = '') => socketLog.push(`${((Date.now() - sockT0) / 1000).toFixed(1)}s ${what}${extra}`);
  rider.on('websocket', (ws) => {
    mark('WS OPEN', ` ${ws.url()}`);
    ws.on('framereceived', (f) => {
      mark('WS recv', ` ${String(f.payload).slice(0, 140).replace(/\s+/g, ' ')}`);
      socketFrames.push(`recv ${String(f.payload).slice(0, 700).replace(/\s+/g, ' ')}`);
    });
    ws.on('framesent', (f) => socketFrames.push(`sent ${String(f.payload).slice(0, 180)}`));
    ws.on('close', () => mark('WS CLOSE'));
    ws.on('socketerror', (e) => mark('WS ERROR', ` ${String(e).slice(0, 120)}`));
  });
  // The SockJS URL names the transport, and for the streaming transports the response only finishes
  // when the session ends, so its duration is the session's life. A websocket upgrade finishes its
  // handshake immediately, so its lifetime comes from the socket's own close event instead.
  const wsKind = (u) => {
    if (/\/websocket(\?|$)/.test(u)) return 'websocket';
    if (u.includes('/xhr_streaming')) return 'xhr_streaming';
    if (u.includes('/xhr_send')) return 'xhr_send';
    if (/\/xhr(\?|$)/.test(u)) return 'xhr';
    if (u.includes('/jsonp')) return 'jsonp';
    return 'other';
  };
  const wsOpen = new Map();
  const wsEnd = (url, how) => {
    const s = wsOpen.get(url);
    if (!s || s.kind === 'websocket') return;
    wsOpen.delete(url);
    mark('STREAM END', ` ${s.kind} lived ${((Date.now() - s.t) / 1000).toFixed(1)}s (${how})`);
  };
  rider.on('request', (r) => {
    if (!r.url().includes('/ws/')) return;
    wsOpen.set(r.url(), { t: Date.now(), kind: wsKind(r.url()) });
    mark('HTTP ws-req', ` ${wsKind(r.url())} ${r.method()} ${r.url().replace(BASE, '').slice(0, 140)}`);
  });
  rider.on('response', (r) => { if (r.url().includes('/ws/')) mark('HTTP ws-res', ` ${wsKind(r.url())} ${r.status()}`); });
  rider.on('requestfinished', (r) => { if (r.url().includes('/ws/')) wsEnd(r.url(), 'finished'); });
  rider.on('requestfailed', (r) => { if (r.url().includes('/ws/')) wsEnd(r.url(), `failed ${r.failure()?.errorText ?? ''}`); });
  rider.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text().slice(0, 180)}`));
  await register(rider, RIDER, 'RIDER', 'rider');
  await rider.waitForSelector('.locate-btn', { timeout: 30000 });
  await shot(rider, 'rider-03-home');

  const driverCtx = await mk({ width: 1440, height: 800 });
  const driver = await driverCtx.newPage();
  watch(driver, 'driver');
  await register(driver, DRIVER, 'DRIVER', 'driver');
  await driver.waitForSelector('#lic', { timeout: 30000 });
  await shot(driver, 'driver-03-setup');
  expect(await driver.locator('.vt').count() === 5, 'driver setup: five vehicle types to choose from');
  expect(await driver.locator('.setup-sheet button.cta').isDisabled(), 'driver setup: Continue disabled until vehicle details are filled');
  await driverSetup(driver, 'STANDARD', 'JRN' + TS);
  await driver.waitForSelector('button:has-text("Go online")', { timeout: 30000 });
  await shot(driver, 'driver-04-offline');
  // A browser position is only a suggestion: Go online needs a location the driver confirmed.
  await driver.click('button:has-text("Go online")');
  await driver.waitForSelector('[data-testid=driver-need-location]', { timeout: 10000 });
  expect(true, 'driver: Go online without a confirmed location asks to set it first');
  await driver.click('[data-testid=driver-locate]');
  await driver.waitForSelector('[data-testid=loc-yes]', { timeout: 20000 });
  await shot(driver, 'driver-04c-confirm-location');
  await driver.click('[data-testid=loc-yes]');
  await driver.click('button:has-text("Go online")');
  await driver.waitForSelector('.pill', { timeout: 30000 });
  expect(true, 'driver: setup, go online');
  await shot(driver, 'driver-05-online');
  expect(await driver.locator('[data-testid=driver-locate]').count() === 1, 'driver: current-location button present');
  const rects = async (sel) => driver.locator(sel).first().boundingBox();
  const pillB = await rects('.pill');
  const offB = await rects('.offline-btn');
  const locB = await rects('[data-testid=driver-locate]');
  const overlap = (a, b) => !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
  expect(!overlap(pillB, offB) && !overlap(pillB, locB) && !overlap(offB, locB), 'driver: Online pill, Go offline and locate button do not overlap');
  const carBefore = await driver.locator('.leaflet-marker-icon').first().boundingBox();
  const mapB = await driver.locator('.map-host').boundingBox();
  await driver.mouse.click(mapB.x + mapB.width * 0.3, mapB.y + mapB.height * 0.65);
  await driver.waitForTimeout(800);
  const carAfter = await driver.locator('.leaflet-marker-icon').first().boundingBox();
  expect(Math.abs(carAfter.x - carBefore.x) > 20 || Math.abs(carAfter.y - carBefore.y) > 20, 'driver: tapping the map sets the driver position (pin moves)');
  await driver.waitForTimeout(7000);

  await rider.click('.locate-btn');
  await rider.waitForSelector('[data-testid=loc-yes]', { timeout: 20000 });
  expect(await rider.locator('.hint-card >> text=Pickup').count() === 1, 'rider: browser location is not used until the user confirms it');
  await shot(rider, 'rider-03b-confirm-location');
  await rider.click('[data-testid=loc-yes]');
  await rider.waitForSelector('.hint-card >> text=Dropoff', { timeout: 15000 });
  expect(true, 'rider: confirming the detected location sets pickup (hint moves to Dropoff)');
  await rider.waitForTimeout(1500);
  await shot(rider, 'rider-04-pickup-set');
  {
    const mb = await rider.locator('.map-host').boundingBox();
    await rider.mouse.click(mb.x + mb.width / 2 + 3, mb.y + mb.height / 2 + 3);
    await rider.waitForSelector('[data-testid=trip-error]', { timeout: 8000 });
    expect((await rider.locator('.sheet').count()) === 0, 'rider: a destination on top of the pickup shows an error and no fare sheet');
    expect((await rider.locator('.sheet .cta').count()) === 0, 'rider: no ride can be requested for a 0 km trip');
    await shot(rider, 'rider-04b-too-close');
  }
  // A place name that comes back from the geocoder is resolved data, not a proper noun: it has to arrive in
  // the language the screen is in. Giza is the case that caught this - an English search was answered
  // "الجيزة", and that label then travelled to an English earnings screen.
  {
    // The API request context does not share the page's storage, so the token has to be passed: without it
    // the gateway answers 401 and the check measures nothing.
    const searchToken = await rider.evaluate(() => localStorage.getItem('rh.access_token'));
    const searchIn = async (lang) => {
      const res = await rider.request.get(`${BASE}/api/maps/search?q=Giza&limit=3&lang=${lang}`,
        { headers: { Authorization: `Bearer ${searchToken}` }, timeout: 60000 });
      const text = await res.text().catch(() => '');
      let body = null;
      try { body = JSON.parse(text); } catch { /* reported below */ }
      const names = (body?.data?.results ?? []).map((r) => r.name ?? '');
      return { status: res.status(), names, text: text.slice(0, 160).replace(/\s+/g, ' ') };
    };
    const en = await searchIn('en');
    expect(en.status === 200 && en.names.length > 0 && en.names.every((n) => !/[\u0600-\u06FF]/.test(n)),
      `map search: an English search answers in Latin script (${en.status} ${en.names.join(' | ') || en.text || 'empty'})`);
    // The Arabic request has to be answered, but it cannot be required to come back in Arabic script: the
    // providers hold whatever names they hold, and asking for "Giza" in Arabic returns small places in France
    // that have no Arabic name at all. What the app owes is that it asks in the interface language and never
    // prints a name in the wrong script for that language - the English check above is the one that caught
    // the real defect, and the earnings check later asserts the same thing end to end.
    const ar = await searchIn('ar');
    expect(ar.status === 200 && ar.names.length > 0,
      `map search: an Arabic search is answered (${ar.status} ${ar.names.join(' | ') || ar.text || 'empty'})`);
  }
  // Destination search must return real places through the real backend.
  await rider.fill('#destination-search', 'Tahrir');
  await rider.waitForSelector('.search-result', { timeout: 40000 });
  const nResults = await rider.locator('.search-result').count();
  expect(nResults > 0, `rider: destination search shows ${nResults} places`);
  await shot(rider, 'rider-04b-search-results');
  const hintBox = await rider.locator('.hint-card').boundingBox();
  const searchBox = await rider.locator('app-place-search').boundingBox();
  expect(hintBox.y + hintBox.height <= searchBox.y, 'rider: hint card does not overlap the search box');
  // The half of this app that had never been walked: what the rider sees when the fare does not arrive.
  // The pricing call is held open - the same thing a bad connection does - and the fare sheet has to say
  // so and offer a retry instead of shimmering forever with nothing to tap.
  await rider.route('**/api/pricing/estimate', async () => { /* never answered */ });
  // The search is proximity-ordered, so the first suggestion can be the place the pickup sits in, which
  // the app correctly refuses as too close. Try the results in order and take the first that is a trip;
  // waiting for the sheet or the refusal means a rejected destination reads as that, not as a timeout.
  let confirmOutcome = 'none';
  for (let i = 0; i < 3 && confirmOutcome !== 'vehicle'; i++) {
    if (i > 0) {
      await rider.fill('#destination-search', 'Tahrir');
      await rider.waitForSelector('.search-result', { timeout: 40000 });
    }
    await rider.locator('.search-result').nth(i).click();
    await rider.waitForSelector('[data-testid=dest-confirm]', { timeout: 10000 });
    if (i === 0) {
      expect(await rider.locator('.leaflet-marker-icon').count() >= 2, 'rider: picking a suggestion drops a marker on the place');
      await rider.waitForTimeout(1200);
      await shot(rider, 'rider-04c-destination-marker');
    }
    await rider.click('[data-testid=dest-confirm-btn]');
    confirmOutcome = await rider.waitForFunction(() => (
      document.querySelector('[data-testid=vehicle-sheet]') ? 'vehicle'
        : document.querySelector('[data-testid=trip-error]') ? 'refused' : null
    ), null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => 'timeout');
  }
  expect(confirmOutcome === 'vehicle',
    `rider: a searched destination opens the vehicle sheet (${confirmOutcome})`);
  await rider.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 60000 });
  expect(await rider.locator('[data-testid=vehicle-sheet] .tier').count() === 5, 'rider: vehicle choice step lists 5 vehicle types');
  expect(await rider.locator('[data-testid=vehicle-sheet] .tier-price').count() === 0, 'rider: no fares shown before a vehicle is chosen');
  await shot(rider, 'rider-04d-vehicle-choice');
  await noOverlapWithNav(rider, '[data-testid=vehicle-continue]', 'rider vehicle sheet 1440x800');
  await riderPickVehicle(rider, 'MOTO', { expectFare: false });
  const fareError = await rider.waitForSelector('[data-testid=fare-error]', { timeout: 40000 })
    .then(() => true).catch(() => false);
  expect(fareError, 'rider: a fare that never comes back says so instead of shimmering forever');
  expect(await rider.locator('[data-testid=fare-retry]').count() === 1,
    'rider: the failed fare offers a retry');
  await shot(rider, 'rider-04c2-fare-unavailable');
  await rider.unroute('**/api/pricing/estimate');
  await rider.click('[data-testid=fare-retry]');
  const fareRecovered = await rider.waitForFunction(() =>
    document.querySelectorAll('[data-testid=fare-error]').length === 0
    && document.querySelectorAll('.tier-price strong').length === 1,
  null, { timeout: 30000 }).then(() => true).catch(() => false);
  expect(fareRecovered, 'rider: retrying once the fares come back clears the error and prices the ride');
  expectNoDriver = true;
  await rider.click('.sheet .cta');
  await rider.waitForSelector('[data-testid=request-error]', { timeout: 30000 });
  expectNoDriver = false;
  expect(true, 'rider: no MOTO driver online, request refused with a clear message');
  await shot(rider, 'rider-04e-no-moto-driver');
  await rider.click('[data-testid=change-vehicle]');
  await riderPickVehicle(rider, 'STANDARD');
  const km = await rider.textContent('.route-summary').catch(() => '');
  expect(/[1-9]/.test(km ?? ''), `rider: real route and fare estimates (summary "${(km ?? '').replace(/\s+/g, ' ').trim()}")`);
  await shot(rider, 'rider-05-estimate-sheet');
  await noOverlapWithNav(rider, '.sheet .cta', 'rider estimate sheet 1440x800');

  const minFare = async () => {
    const text = (await rider.textContent('.tier-price strong').catch(() => '')) ?? '';
    const digits = text.match(/\d+/);
    return digits ? Number(digits[0]) : NaN;
  };
  const fareBeforePromo = await minFare();
  await rider.fill('.promo-row input', 'RIDE20');
  await rider.click('.promo-btn');
  await rider.waitForFunction((before) => {
    const digits = document.querySelector('.tier-price strong')?.textContent?.match(/\d+/);
    return digits ? Number(digits[0]) < before : false;
  }, fareBeforePromo, { timeout: 30000 });
  expect(true, `rider: promo RIDE20 lowers the fare (${fareBeforePromo} -> ${await minFare()})`);
  await shot(rider, 'rider-05b-promo');

  await rider.click('.sheet .cta');
  await rider.waitForSelector('.sheet >> text=/Finding|finding|Looking/', { timeout: 30000 }).catch(() => {});
  await shot(rider, 'rider-06-searching');

  await driver.waitForSelector('.request-card', { timeout: 90000 });
  expect(true, 'driver: receives the ride request in the UI');
  await shot(driver, 'driver-06-request');
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 30000 });
  await shot(driver, 'driver-07-accepted');

  await rider.waitForSelector('text=/on (the|his|her) way|On the way|Driver/i', { timeout: 60000 }).catch(() => {});
  await rider.waitForTimeout(6000);
  await shot(rider, 'rider-07-driver-assigned');
  const eta = await rider.textContent('.sheet').catch(() => '');
  expect(!/Finding/i.test(eta ?? ''), 'rider: UI left the searching state after driver accepted');
  // A driver whose position has not arrived yet used to be routed from (0, 0), which put "10,471 min
  // away" on the sheet. No rider waits a week for a car two kilometres away, so the figure is asserted
  // against the trip's own distance rather than against nothing.
  const etaText = (await rider.locator('[data-testid=trip-eta]').innerText().catch(() => '')).trim();
  expect(etaText.length > 0, `rider: the ETA slot is never blank while the trip is live (${etaText || 'empty'})`);
  const etaMatch = etaText.match(/(\d[\d,]*)/);
  const etaValue = etaMatch ? Number(etaMatch[1].replace(/,/g, '')) : null;
  expect(etaValue === null || etaValue < 120, `rider: any arrival estimate shown is plausible (${etaText})`);

  // The same card in Arabic: the colour is a resolved attribute and must follow the interface
  // language, while the make, the model and the driver's name stay as they are.
  await rider.click('[data-testid=lang-toggle]');
  await settled(rider, () => (document.documentElement.dir || document.body.dir) === 'rtl',
    'the rider card re-rendered in Arabic');
  await settled(rider, () => {
    const car = document.querySelector('[data-testid=driver-car]')?.textContent?.trim() ?? '';
    return /[\u0600-\u06FF]/.test(car);
  }, 'the Arabic driver card carries a colour in Arabic');
  await tallShot(rider, 'rider-07b-driver-card-ar', 1000);
  const arCar = (await rider.locator('[data-testid=driver-car]').innerText()).trim();
  await rider.click('[data-testid=lang-toggle]');
  await settled(rider, () => (document.documentElement.dir || document.body.dir) !== 'rtl',
    'the rider card re-rendered in English');
  expect(/[\u0600-\u06FF]/.test(arCar), `rider: the Arabic card's colour is Arabic, not the stored key (${arCar})`);

  await settled(rider, () => {
    const name = document.querySelector('[data-testid=driver-name]')?.textContent?.trim() ?? '';
    const plate = document.querySelector('[data-testid=driver-plate]')?.textContent?.trim() ?? '';
    return name.length > 0 && plate.length > 0;
  }, 'the driver card shows its name and plate');
  const cardName = (await rider.textContent('[data-testid=driver-name]').catch(() => '')) ?? '';
  const cardPlate = (await rider.textContent('[data-testid=driver-plate]').catch(() => '')) ?? '';
  const cardCar = (await rider.textContent('[data-testid=driver-car]').catch(() => '')) ?? '';
  const callHref = (await rider.getAttribute('[data-testid=call-driver]', 'href').catch(() => '')) ?? '';
  expect(cardName.trim().length > 0, 'rider: the on-the-way sheet shows the driver name');
  expect(cardPlate.includes('PL-'), 'rider: the on-the-way sheet shows the vehicle plate');
  expect(cardCar.trim().length > 0, 'rider: the on-the-way sheet shows the car make and model');
  expect(/^tel:\+?\d+/.test(callHref), 'rider: the call action dials the driver number');
  expect(await rider.locator('[data-testid=trip-dropoff]').count() === 1, 'rider: the on-the-way sheet shows the destination');
  expect(await rider.locator('[data-testid=cancel-ride]').count() === 1, 'rider: an accepted ride offers cancel');

  // Parked-rider experiment: 40 seconds with no navigation and no interaction. If the session dies on
  // its own the log says when; if it survives, the socket was never the thing closing and the earlier
  // sessions died with the page loads the journey does between steps.
  const parkFrom = socketLog.length;
  mark('PARK START');
  await rider.waitForTimeout(40000);
  mark('PARK END');
  console.log(`SOCKET LOG DURING PARK (${socketLog.length - parkFrom}):`);
  socketLog.slice(parkFrom).forEach((l) => console.log(`  ${l}`));
  expect(await rider.locator('[data-testid=cancel-ride]').count() === 1, 'rider: parked 40 s on the live trip, the screen still shows it');

  await rider.route(/\/api\/rides\/[0-9a-fA-F-]{36}$/, (route) =>
    route.request().method() === 'GET' ? route.abort() : route.continue());
  // The notification catch-up poll is also a REST read of the same event, so blocking the ride GET
  // alone would leave a second path open and a passing assertion would prove nothing about the socket.
  await rider.route(/\/api\/notifications\/me$/, (route) =>
    route.request().method() === 'GET' ? route.abort() : route.continue());
  // Read what the screen says before the start, in whatever language the app resolved it to, rather
  // than comparing against a literal typed here: an English-only expectation would pass in English
  // and fail in Arabic for the wrong reason.
  const sheetBefore = (await rider.evaluate(() => document.querySelector('.sheet')?.textContent ?? '')).trim();
  await driver.click('button:has-text("Start trip")');
  await driver.waitForSelector('button:has-text("Complete trip")', { timeout: 30000 });
  console.log(`SOCKET FRAMES (${socketFrames.length}):`);
  socketFrames.slice(-25).forEach((f) => console.log(`  ${f}`));
  console.log(`RIDER CONSOLE (${consoleLines.length}):`);
  consoleLines.slice(-25).forEach((l) => console.log(`  ${l}`));
  // The app's own socket path, separated from the map's noise: what the notification service handed
  // on, and which clause of the rider screen's guard rejected it.
  console.log('APP SOCKET LOG:');
  consoleLines.filter((l) => /\[notif\]|\[ride-socket\]|\[applyRide\]/.test(l)).forEach((l) => console.log(`  ${l}`));
  console.log(`SOCKET LOG (${socketLog.length}):`);
  socketLog.forEach((l) => console.log(`  ${l}`));
  // The rider's ride GET is aborted for this window, so the poll cannot be what moved the screen.
  // The sheet has to become something else, and lose the cancel control, on the socket alone.
  // The predicate runs inside the page, so the "before" text is passed in as an argument. A closure
  // over a variable that only exists in node throws a ReferenceError in the page and the wait rejects
  // at once, which is what made this assertion fail for the wrong reason twice.
  let followedOnSocket = true;
  try {
    await rider.waitForFunction((before) => {
      const now = (document.querySelector('.sheet')?.textContent ?? '').trim();
      const cancel = document.querySelectorAll('[data-testid=cancel-ride]').length;
      return now.length > 0 && now !== before && cancel === 0;
    }, sheetBefore, { timeout: 25000 });
  } catch (e) {
    followedOnSocket = false;
    problem(`rider: the screen never left the on-the-way state on the socket alone (${String(e.message).split('\n')[0]})`);
  }
  expect(followedOnSocket, 'rider: the screen leaves the on-the-way state with the REST poll aborted, so the socket carried it');
  // The slot has two fallbacks and they are not interchangeable: before the trip starts the app is
  // locating the driver, once it is under way the driver is in the car. A started trip that still
  // says "Locating driver" tells the rider something the app does not mean.
  const etaState = await rider.getAttribute('[data-testid=trip-eta]', 'data-eta-state').catch(() => null);
  expect(etaState === 'estimate' || etaState === 'estimating',
    `rider: a started trip never shows the pre-start ETA fallback (${etaState ?? 'missing'})`);
  const plateText = (await rider.locator('[data-testid=driver-plate]').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  expect(/plate|لوحة/i.test(plateText), `rider: the plate reads as a plate, not a bare number (${plateText})`);
  await shot(driver, 'driver-08-in-progress');
  // A started trip offers no cancel control: a button whose only outcome is an error is a defect, so
  // the refusal is asserted against the API below instead of through a control the rider should not have.
  const riderToken = await rider.evaluate(() => localStorage.getItem('rh.access_token'));
  const historyRes = await rider.request.get(`${BASE}/api/rides/rider/history`, { headers: { Authorization: `Bearer ${riderToken}` } });
  const historyBody = await historyRes.json().catch(() => null);
  const liveRide = (historyBody?.data ?? []).find((x) => x.status === 'IN_PROGRESS');
  expect(!!liveRide?.id, `rider API: the rider's history reports the live trip (${liveRide?.id ?? 'none'})`);
  const refusalRes = await rider.request.put(`${BASE}/api/rides/${liveRide.id}/cancel`, {
    headers: { Authorization: `Bearer ${riderToken}` },
    data: { cancelledBy: 'RIDER', reason: 'Changed my mind' },
  });
  const refusalBody = await refusalRes.text();
  expect(refusalRes.status() >= 400 && /already started/i.test(refusalBody),
    `ride API: cancelling a started trip is refused (${refusalRes.status()} ${refusalBody.slice(0, 200)})`);
  await shot(rider, 'rider-08b-no-cancel-when-started');
  expect(await driver.locator('button:has-text("Complete trip")').count() === 1, 'ride: the started trip is still in progress after the refused cancel');
  await rider.unroute(/\/api\/rides\/[0-9a-fA-F-]{36}$/);
  await rider.unroute(/\/api\/notifications\/me$/);
  // The journey aborts the rider's ride polling above to prove the socket carries the accept, so the screen
  // can only leave ACCEPTED once that polling is restored. Assert the rule where it can be observed: with the
  // screen caught up, a started trip offers no cancel control.
  await rider.waitForFunction(() => document.querySelectorAll('[data-testid=cancel-ride]').length === 0, null, { timeout: 30000 }).catch(() => {});
  expect(await rider.locator('[data-testid=cancel-ride]').count() === 0, 'rider: no cancel control once the trip is IN_PROGRESS');
  await rider.waitForTimeout(6000);
  expect(await rider.locator('text=Where to?').count() === 0, 'rider: still on the live trip after the refused cancel, not sent home');
  await shot(rider, 'rider-08c-still-on-trip');
  await driver.waitForTimeout(7000);
  await shot(rider, 'rider-08-in-progress');
  // The case the poll is the safety net for: the socket and every REST read are down when the trip
  // ends, so the rider cannot know until it comes back. A real rider loses the socket to a tunnel, a
  // backgrounded tab or a dead zone, and what matters is that the screen is right afterwards.
  await riderCtx.setOffline(true);
  mark('OFFLINE START');
  await driver.click('button:has-text("Complete trip")');
  await driver.waitForSelector('text=Trip completed', { timeout: 30000 });
  await shot(driver, 'driver-09-completed');
  expect(true, 'driver: accept, start, complete from the UI');
  await rider.waitForTimeout(9000);
  const offlineSheet = (await rider.evaluate(() => document.querySelector('.sheet')?.textContent ?? '')).trim();
  expect(!/Pay/.test(offlineSheet), 'rider: with the socket and REST both down the screen cannot already show the trip as ended');
  await shot(rider, 'rider-08d-offline');
  await riderCtx.setOffline(false);
  mark('OFFLINE END');
  await rider.waitForSelector('button:has-text("Pay (test mode)")', { timeout: 90000 });
  expect(true, 'rider: after the outage the screen caught up on its own, so the poll is the safety net it is meant to be');

  await rider.waitForSelector('button:has-text("Pay (test mode)")', { timeout: 90000 });
  await shot(rider, 'rider-09-done-pay');
  await rider.click('button:has-text("Pay (test mode)")');
  await rider.waitForSelector('.paid-ok', { timeout: 60000 });
  await rider.waitForFunction(() => /RCT-/.test(document.querySelector('.paid-ok')?.textContent ?? ''), null, { timeout: 30000 });
  expect(true, 'rider: simulated test-mode payment and receipt shown');
  paidSeed = true;
  const riderPaidText = (await rider.locator('.fare-total').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  const paidToken = await rider.evaluate(() => localStorage.getItem('rh.access_token'));
  const paidHistory = await rider.request.get(`${BASE}/api/rides/rider/history`, {
    headers: { Authorization: `Bearer ${paidToken}` },
  }).then((r) => r.json()).catch(() => null);
  const paidRide = (paidHistory?.data ?? []).find((r) => r.status === 'COMPLETED' && r.fare);
  const paidRideId = paidRide?.id ?? '';
  expect(await rider.locator('button:has-text("Pay (test mode)")').count() === 0, 'rider: the pay button is gone once the ride is paid');
  const paymentMail = await mailFor((m) => `${m.To[0].Mailbox}@${m.To[0].Domain}` === RIDER.email
    && /payment/i.test(m.Content.Headers.Subject?.[0] ?? ''));
  expect(!!paymentMail, 'email: the payment confirmation reached the rider mailbox');
  const sentFrom = paymentMail ? `${paymentMail.From.Mailbox}@${paymentMail.From.Domain}` : 'none';
  expect(sentFrom === (process.env.EXPECTED_MAIL_FROM ?? 'ryde@e2e.test'), `email: the message carries the configured From (${sentFrom})`);
  const mailBody = rawMailText(paymentMail ? (paymentMail.Content.Body ?? '') : '');
  expect(/id="email-heading"/.test(mailBody) && /id="ride-reference"/.test(mailBody),
    'email: the payment email uses the branded template');
  expect(/EGP/.test(mailBody) && /RCT-/.test(mailBody),
    'email: the payment email carries the amount and the ride reference');
  expect(/dir="ltr"/.test(mailBody), 'email: the English email declares its direction');
  await rider.click('.rate .star[aria-label="3 star"]');
  await rider.click('.rate .rate-submit');
  await rider.waitForSelector('[data-testid=rated]', { timeout: 20000 });
  expect(true, 'rider: rates the driver');
  await shot(rider, 'rider-10-paid-rated');

  await driver.click('.star[aria-label="4 star"]');
  await driver.click('button:has-text("Submit rating")');
  await driver.waitForSelector('[data-testid=rated]', { timeout: 20000 });
  expect(true, 'driver: rates the rider');
  await shot(driver, 'driver-10-rated');
  await driver.click('button:has-text("Back online")');

  await rider.click('.rate ~ .ghost, button.ghost >> text=/Back/').catch(() => {});
  await rider.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
  await rider.waitForSelector('.ride-card', { timeout: 30000 });
  expect(true, 'rider: trips history lists the ride');
  await shot(rider, 'rider-11-trips');

  const requestStandardRide = async () => {
    await rider.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await rider.waitForSelector('.locate-btn', { timeout: 20000 });
    await rider.click('.locate-btn');
    await rider.waitForSelector('.hint-card >> text=Dropoff', { timeout: 15000 });
    await rider.waitForTimeout(1300);
    // A rider picks a destination by naming it, not by tapping a patch of road. Tapping the map made
    // both ends reverse-geocode to the same district, which is honest but proves nothing about the
    // addresses, so this ride names its destination like a person would.
    await rider.fill('#destination-search', 'Tahrir');
    await rider.waitForSelector('.search-result', { timeout: 40000 });
    await rider.locator('.search-result').first().click();
    await rider.waitForSelector('[data-testid=dest-confirm]', { timeout: 15000 });
    await rider.click('[data-testid=dest-confirm-btn]');
    await rider.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 60000 });
    await riderPickVehicle(rider, 'STANDARD');
    await rider.click('.sheet .cta');
  };
  const riderCancel = async () => {
    await rider.waitForSelector('[data-testid=cancel-ride]', { timeout: 30000 });
    await rider.locator('[data-testid=cancel-ride]').first().click();
    await rider.waitForFunction(() => document.querySelectorAll('[data-testid=cancel-ride]').length === 0, null, { timeout: 30000 });
  };

  await requestStandardRide();
  await driver.waitForSelector('.request-card .cta', { timeout: 90000 });
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 30000 });
  await driver.click('button:has-text("Start trip")');
  await driver.waitForSelector('[data-testid=end-early]', { timeout: 30000 });
  expect(await driver.locator('[data-testid=cancel-ride]').count() === 0, 'driver: a started trip offers End trip early instead of a Cancel that cannot work');
  await shot(driver, 'driver-11b-end-early-offered');
  await driver.click('[data-testid=end-early]');
  await driver.selectOption('[data-testid=end-early-reason]', 'BREAKDOWN');
  await driver.click('[data-testid=end-early-yes]');
  await driver.waitForSelector('[data-testid=ended-early-note]', { timeout: 30000 });
  await settled(driver, () => /\d/.test(document.querySelector('.fare')?.textContent ?? ''), 'the early-end fare is a figure');
  const shortFare = (await driver.locator('.fare').first().innerText()).replace(/\s+/g, ' ').trim();
  expect(/\d/.test(shortFare), `driver: an early end completes with a fare for the distance driven (${shortFare})`);
  expect(/Breakdown/i.test(await driver.locator('[data-testid=ended-early-note]').innerText()), 'driver: the completed screen says why the trip ended short');
  await shot(driver, 'driver-11c-ended-early');
  await rider.waitForSelector('[data-testid=ended-early-rider]', { timeout: 90000 });
  const riderNote = (await rider.locator('[data-testid=ended-early-rider]').innerText()).replace(/\s+/g, ' ').trim();
  expect(/Breakdown/i.test(riderNote), `rider: the receipt says why the trip ended early ("${riderNote}")`);
  // The completion has to reach the driver's screen even when the socket is not there to carry it: the
  // office can end a trip, and a phone on a bad network has no socket half the time. Here the end-early
  // call is made from outside the page and the page's socket is aborted, so the 15s poll is the only
  // thing that can move the screen.
  // The driver is on the completed screen from the ride above, where no offer can reach them: reload
  // first, so this ride starts from the same place a working shift would.
  await driver.reload({ waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('[data-testid=go-offline], .locate-btn', { timeout: 30000 });
  await driver.route('**/ws/notifications/**', (r) => r.abort());
  await requestStandardRide();
  await driver.waitForSelector('.request-card .cta', { timeout: 90000 });
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 30000 });
  await driver.click('button:has-text("Start trip")');
  await driver.waitForSelector('[data-testid=end-early]', { timeout: 30000 });
  const riderTok = await rider.evaluate(() => localStorage.getItem('rh.access_token'));
  const driverTok = await driver.evaluate(() => localStorage.getItem('rh.access_token'));
  const liveHistory = await rider.request.get(`${BASE}/api/rides/rider/history`, {
    headers: { Authorization: `Bearer ${riderTok}` },
  }).then((r) => r.json()).catch(() => null);
  const liveId = (liveHistory?.data ?? []).find((x) => x.status === 'IN_PROGRESS')?.id;
  expect(!!liveId, `driver: the live trip is on the server before the office ends it (${liveId ?? 'none'})`);
  const officeEnd = await driver.request.put(`${BASE}/api/rides/${liveId}/end-early`, {
    headers: { Authorization: `Bearer ${driverTok}` },
    data: { reason: 'ROAD_CLOSED' },
  });
  expect(officeEnd.status() === 200, `driver: an early end made outside the page is accepted (${officeEnd.status()})`);
  const fromPoll = await driver.waitForSelector('[data-testid=ended-early-note]', { timeout: 45000 })
    .then(() => true).catch(() => false);
  expect(fromPoll, 'driver: the poll alone carries a completion to the driver screen, with the socket aborted');
  await shot(driver, 'driver-11e-completed-from-poll');
  await driver.unroute('**/ws/notifications/**');
  // Left on the completed screen, which is where the next section expects to find the driver.
  // The receipt carries the money as well as the reason: the fare the driver was shown for the same
  // ride. A receipt with no total is what the screen showed when the socket carried the completion
  // and the poll had already stopped.
  const riderTotal = (await rider.locator('.fare-total').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  expect(/\d/.test(riderTotal), `rider: the early-end receipt shows a total (${riderTotal || 'none'})`);
  const driverFareNum = (shortFare.match(/[\d.]+/) ?? [''])[0];
  expect(!!driverFareNum && riderTotal.includes(driverFareNum),
    `rider: the receipt total is the fare the driver was shown (${riderTotal} vs ${shortFare})`);
  await shot(rider, 'rider-11c-ended-early');
  await driver.click('button:has-text("Back online")');
  await rider.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
  await rider.waitForSelector('.ride-card', { timeout: 30000 });
  expect(true, 'rider: the early-ended trip is in the history');

  await requestStandardRide();
  await driver.waitForSelector('.request-card', { timeout: 90000 });
  const cardText = await driver.locator('.request-card').innerText();
  expect(/EGP/.test(cardText), 'driver: request card shows a fare in EGP');
  expect(/km/.test(cardText), 'driver: request card shows the trip distance');
  expect(await driver.locator('[data-testid=decline-request]').count() === 1, 'driver: request card has a Decline button');
  await shot(driver, 'driver-11-request-card-fare-decline');
  // The same sheet in Arabic. The rider's own place name keeps the script they wrote it in; the parts
  // the geocoder resolved follow in the interface language. Toggled in place so the live request is
  // not lost, then toggled back before the journey continues in English.
  await driver.click('[data-testid=lang-toggle]');
  await settled(driver, () => (document.documentElement.dir || document.body.dir) === 'rtl',
    'the request sheet re-rendered in Arabic');
  await tallShot(driver, 'driver-11d-request-card-ar', 1000);
  await driver.click('[data-testid=lang-toggle]');
  await settled(driver, () => (document.documentElement.dir || document.body.dir) !== 'rtl',
    'the request sheet re-rendered in English');
  await driver.click('[data-testid=decline-request]');
  await driver.waitForFunction(() => document.querySelectorAll('.request-card').length === 0, null, { timeout: 20000 });
  await driver.waitForTimeout(17000);
  expect(await driver.locator('.request-card').count() === 0, 'driver: a declined request is not offered again to the same driver');
  await riderCancel();
  expect(true, 'rider: cancels a ride that nobody accepted');

  // One failed poll must not freeze the driver's feed. Drop the first history request, then require
  // that the next refresh still reaches the server and that a new offer still reaches the screen.
  const feedHistory = '**/api/rides/driver/*/history';
  const feed = { hits: 0, dropped: 0 };
  await driver.route(feedHistory, async (route) => {
    feed.hits += 1;
    if (feed.dropped === 0) {
      feed.dropped += 1;
      await route.abort('failed');
      return;
    }
    await route.continue();
  });
  const dropBy = Date.now() + 30000;
  while (feed.dropped === 0 && Date.now() < dropBy) await driver.waitForTimeout(250);
  expect(feed.dropped === 1, 'driver: the harness dropped one poll of the ride feed');
  const retryBy = Date.now() + 45000;
  while (feed.hits < 2 && Date.now() < retryBy) await driver.waitForTimeout(250);
  expect(feed.hits >= 2, `driver: a refresh after the failed poll still reached the server (${feed.hits} requests)`);

  await requestStandardRide();
  await driver.waitForSelector('.request-card .cta', { timeout: 90000 });
  expect(true, 'driver: a new offer still reaches the screen after a failed poll');
  await driver.unroute(feedHistory);
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 30000 });
  await driver.reload({ waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 60000 });
  expect(true, 'driver: reload during an accepted ride resumes it (Start trip still offered)');
  await rider.waitForTimeout(4000);
  const t0 = Date.now();
  await riderCancel();
  await driver.waitForSelector('[data-testid=driver-notice]', { timeout: 40000 });
  console.log('INFO driver cleared the cancelled ride after ms', Date.now() - t0);
  expect(await driver.locator('button:has-text("Start trip")').count() === 0, 'driver: Start trip disappears after the rider cancels (real stack)');
  await shot(driver, 'driver-12-rider-cancelled');
  expect(await driver.locator('[data-testid=driver-notice-close]').count() === 1, 'driver: the notice toast has a close X');
  await driver.click('[data-testid=driver-notice-close]');
  await driver.waitForFunction(() => document.querySelectorAll('[data-testid=driver-notice]').length === 0, null, { timeout: 15000 });
  expect(true, 'driver: clicking the X dismisses the notice toast');
  await driver.waitForTimeout(1500);
  expect(await driver.locator('[data-testid=driver-notice]').count() === 0, 'driver: the dismissed toast does not come back on the next render');
  await driver.waitForSelector('.pill', { timeout: 10000 });
  expect(true, 'driver: back online and waiting after the rider cancelled');

  await requestStandardRide();
  await driver.waitForSelector('.request-card .cta', { timeout: 90000 });
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 30000 });
  expect(await driver.locator('[data-testid=cancel-ride]').count() === 1, 'driver: accepted screen has a Cancel ride button');
  await driver.click('[data-testid=cancel-ride]');
  await driver.waitForSelector('[data-testid=cancel-confirm-text]', { timeout: 10000 });
  await driver.click('[data-testid=cancel-ride-no]');
  await driver.waitForTimeout(500);
  expect(await driver.locator('button:has-text("Start trip")').count() === 1, 'driver: "Keep the ride" leaves the ride untouched');
  await driver.click('[data-testid=cancel-ride]');
  await driver.click('[data-testid=cancel-ride-yes]');
  await driver.waitForSelector('[data-testid=driver-notice]', { timeout: 20000 });
  const cancelNotices = await driver.locator('[data-testid=driver-notice]').allInnerTexts();
  expect(/cancelled/i.test(cancelNotices.join(' ')), `driver: confirmed cancel clears the ride and shows a notice (real stack) [${cancelNotices.length} notice(s)]`);
  expect(cancelNotices.length === 1, `driver: one cancelled ride produces exactly one notice, not two [${cancelNotices.length}]`);
  await shot(driver, 'driver-12b-you-cancelled');
  await driver.evaluate(() => {
    window.__behindClicks = 0;
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!(t instanceof Element) || !t.closest('.toast')) window.__behindClicks++;
    }, true);
  });
  const noticeBox = await driver.locator('[data-testid=driver-notice]').first().boundingBox();
  const noticeY = noticeBox.y + noticeBox.height / 2;
  const noticeX = noticeBox.x + noticeBox.width / 2;
  await driver.mouse.move(noticeX, noticeY);
  await driver.mouse.down();
  for (let i = 1; i <= 8; i++) await driver.mouse.move(noticeX - (noticeBox.width / 8) * i, noticeY, { steps: 2 });
  await driver.mouse.up();
  await driver.waitForFunction(() => document.querySelectorAll('[data-testid=driver-notice]').length === 0, null, { timeout: 15000 });
  expect(true, 'driver: swiping the notice toast away dismisses it');
  expect(await driver.evaluate(() => window.__behindClicks) === 0, 'driver: the swipe does not fire the action behind the toast');
  await shot(driver, 'driver-12c-toast-swiped');
  await rider.waitForFunction(() => document.querySelectorAll('[data-testid=cancel-ride]').length === 0, null, { timeout: 45000 });
  expect(true, 'rider: screen clears after the driver cancelled (real stack)');
  await shot(rider, 'rider-12b-driver-cancelled');

  await driver.click('[data-testid=bell]');
  await driver.waitForSelector('[data-testid=notif-item]', { timeout: 20000 });
  const bellText = (await driver.locator('[data-testid=notif-panel]').innerText()).toLowerCase();
  expect(bellText.includes('rider paid'), 'driver: notification list shows the payment from the paid ride');
  expect(bellText.includes('cancel'), 'driver: notification list shows the ride cancellation');
  await shot(driver, 'driver-13-bell');
  await driver.click('[data-testid=bell]');

  expect(paidSeed, 'seed: the rider paid a ride before earnings is checked, so the driver has a paid trip');
  await driver.goto(`${BASE}/earnings`, { waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('.page h1', { timeout: 20000 });
  await driver.waitForTimeout(1500);
  if (paidSeed) {
    // The hero renders before the trips request comes back, so a row count read here can see zero rows
    // on a ride that is there a moment later. Wait for the list to arrive, or for the screen to say
    // itself empty, before counting.
    await driver.waitForFunction(
      () =>
        document.querySelectorAll('.trip').length > 0 ||
        !!document.querySelector('[data-testid=earnings-empty]'),
      null,
      { timeout: 20000 },
    );
    const netText = await driver.locator('[data-testid=earnings-net]').innerText().catch(() => '');
    const netAmount = Number((netText.match(/[0-9]+(?:\.[0-9]+)?/) ?? ['0'])[0]);
    expect(netAmount > 0, `driver: earnings shows a non-zero amount for the paid ride (${netText.trim() || 'no amount'})`);
    const tripRows = await driver.locator('.trip').count();
    expect(tripRows >= 1, `driver: earnings lists at least one trip row (${tripRows})`);
    const fareText = tripRows ? await driver.locator('.trip .t-money b').first().innerText().catch(() => '') : '';
    const fareAmount = Number((fareText.match(/[0-9]+(?:\.[0-9]+)?/) ?? ['0'])[0]);
    expect(fareAmount > 0, `driver: the trip row shows its fare (${fareText.trim() || 'no fare'})`);
    expect(!/\b1 trips\b/.test(await driver.locator('.page').innerText()), 'driver: trip count is singular where it should be');
  } else {
    expect(/EGP|ج\.م/.test(await driver.locator('.page').innerText()), 'driver: earnings page renders (seed missing, so only rendering is checked)');
  }
  // Non-zero is not the same as correct. A fare that reaches the hero without matching the rows, an
  // average that disagrees with net over trips, or a breakdown that does not close are the defects
  // that read as "the numbers look fine" until somebody adds them up.
  if (paidSeed) {
    const moneyOf = async (testid) => {
      const loc = driver.locator(`[data-testid=${testid}]`);
      if (!(await loc.count())) return null;
      const txt = await loc.innerText().catch(() => '');
      const m = txt.match(/-?[0-9]+(?:\.[0-9]+)?/);
      return m ? Number(m[0]) : null;
    };
    const net = await moneyOf('earnings-net');
    const gross = await moneyOf('earnings-gross');
    const fee = Math.abs((await moneyOf('earnings-fee')) ?? 0);
    const tips = (await moneyOf('earnings-tips')) ?? 0;
    const bonuses = (await moneyOf('earnings-bonuses')) ?? 0;
    const trips = await moneyOf('earnings-trips');
    const avgTrip = await moneyOf('earnings-avg-trip');
    const rows = await driver.locator('.trip').count();
    const fareTexts = await driver.locator('.trip .t-money b').allInnerTexts();
    const fareSum = fareTexts.reduce((sum, t) => sum + Number((t.match(/[0-9]+(?:\.[0-9]+)?/) ?? ['0'])[0]), 0);

    expect(net !== null && net > 0, `driver: the earnings total is a figure (${net})`);
    expect(trips === rows, `driver: the trip count (${trips}) matches the rows on screen (${rows})`);
    if (trips) {
      expect(avgTrip !== null && Math.abs(avgTrip - net / trips) <= 0.01,
        `driver: average per trip (${avgTrip}) is the total ${net} over ${trips} trips`);
    }
    if (gross !== null) {
      expect(Math.abs(net - (gross - fee + tips + bonuses)) <= 0.01,
        `driver: the breakdown closes, net ${net} = gross ${gross} - fee ${fee} + tips ${tips} + bonuses ${bonuses}`);
    }
    if (trips && trips === rows && fareTexts.length) {
      const allowed = [net, net + fee - tips - bonuses];
      expect(allowed.some((e) => Math.abs(fareSum - e) <= 0.01),
        `driver: the trip rows add up to the total, rows ${fareSum.toFixed(2)} vs total ${allowed.map((e) => e.toFixed(2)).join(' or ')}`);
    }
  }

  const enPage = await driver.locator('.page').innerText();
  const firstArabic = (enPage.match(/[\u0621-\u064A][\u0621-\u064A\s]*/) ?? [''])[0].trim();
  expect(!/[\u0621-\u064A]/.test(enPage),
    `driver: the English earnings screen carries no Arabic text (found "${firstArabic}")`);
  await tallShot(driver, 'driver-14-earnings');

  // The Arabic earnings screen is where a stray Arabic-Indic digit would reach the driver, and until now
  // only the mock harness checked it, so main's CI proved the English list and assumed the Arabic one.
  // This asserts what the screen shows, in Arabic, on the real stack.
  await driver.evaluate(() => localStorage.setItem('rh.lang', 'ar'));
  await driver.goto(`${BASE}/earnings`, { waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('.page h1', { timeout: 20000 });
  // The Arabic total is fetched after the page mounts, so wait for the list to arrive or for the
  // screen to say itself empty before reading the figure the assertion is about.
  await settled(driver, () =>
    document.querySelectorAll('.trip').length > 0 || !!document.querySelector('[data-testid=earnings-empty]'),
    'the Arabic earnings list arrived');
  const arPage = await driver.locator('.page').innerText();
  expect(/[\u0621-\u064A]/.test(arPage), 'driver: the earnings screen renders in Arabic');
  expect(!/[\u0660-\u0669\u06F0-\u06F9]/.test(arPage),
    `driver: the Arabic earnings screen uses Latin digits (${arPage.replace(/\s+/g, ' ').slice(0, 140)})`);
  const arNet = (await driver.locator('[data-testid=earnings-net]').innerText().catch(() => '')).trim();
  expect(/[0-9]/.test(arNet) && /EGP|ج\.م/.test(arNet),
    `driver: the Arabic earnings total is a Latin-digit figure with its currency (${arNet || 'nothing'})`);
  // A label that carries no letters is not an address: the pickup once rendered as "11513" alone.
  // The labels resolve after the rows paint, and until they do the row shows its "no route" text,
  // which is letters only - so wait for a label that looks like an address before asserting.
  await settled(driver, () => {
    const fallback = ['Route not recorded', 'المسار مش متسجل'];
    const resolved = (v) => {
      const t = (v ?? '').trim();
      return t.length > 0 && !fallback.includes(t);
    };
    return resolved(document.querySelector('[data-testid=trip-from]')?.textContent)
      && resolved(document.querySelector('[data-testid=trip-to]')?.textContent);
  }, 'the trip row route labels resolved');
  const arFrom = (await driver.locator('[data-testid=trip-from]').first().innerText()).trim();
  const arTo = (await driver.locator('[data-testid=trip-to]').first().innerText()).trim();
  expect(/[A-Za-z\u0600-\u06FF]/.test(arFrom), `driver: the Arabic row's pickup reads as an address, not a postcode (${arFrom})`);
  expect(/[A-Za-z\u0600-\u06FF]/.test(arTo), `driver: the Arabic row's dropoff reads as an address (${arTo})`);
  await tallShot(driver, 'driver-14b-earnings-ar');
  await driver.evaluate(() => localStorage.setItem('rh.lang', 'en'));
  await driver.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('.page h1', { timeout: 20000 });
  // The heading paints before the history request returns, so the page text read here saw "Loading"
  // on a ride that is listed a moment later. Wait for a card or for the screen's own empty state.
  await settled(driver, () =>
    document.querySelectorAll('.ride-card').length > 0 || !!document.querySelector('.empty'),
    'the driver trips list finished loading');
  expect(/COMPLETED/i.test(await driver.locator('.page').innerText()), 'driver: trips list shows the completed ride');
  await driver.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('.bottom-nav', { timeout: 30000 });

  // The page swallows both load errors, so a blank form looks like a page with nothing to say.
  // Record what the two calls actually answered, then assert the form was filled from the API.
  const profileLoad = [];
  const onProfileRes = async (res) => {
    const u = res.url();
    if (!/\/api\/(auth\/profile\/me|ratings\/summary)/.test(u)) return;
    let body = '';
    try { body = (await res.text()).slice(0, 200); } catch {}
    profileLoad.push(`${res.status()} ${u} :: ${body}`);
  };
  rider.on('response', onProfileRes);
  // The trips page is the rider's record of what he paid for: it has to name the route and the fare,
  // not just a status and a tier.
  await rider.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
  await settled(rider, () => document.querySelectorAll('.ride-card').length > 0,
    'the rider trips list finished loading');
  const tripCards = await rider.locator('.ride-card').count();
  expect(tripCards >= 2, `rider: the trips page lists the rides he took (${tripCards})`);
  const firstRoute = (await rider.locator('[data-testid=history-route]').first().innerText()).replace(/\s+/g, ' ').trim();
  expect(firstRoute.includes('→') && firstRoute.length > 6,
    `rider: each trip shows pickup to destination (${firstRoute})`);
  const firstFare = (await rider.locator('.ride-card .fare').first().innerText()).replace(/\s+/g, ' ').trim();
  expect(/\d/.test(firstFare) && /[A-Za-z£]/.test(firstFare),
    `rider: each trip shows its fare with a currency (${firstFare})`);
  const payRows = await rider.locator('[data-testid=payment-row]').count();
  expect(payRows >= 1, `rider: the trips page lists the charges he paid (${payRows})`);
  const payAmount = (await rider.locator('[data-testid=payment-amount]').first().innerText()).replace(/\s+/g, ' ').trim();
  expect(/\d/.test(payAmount) && /[A-Za-z£]/.test(payAmount),
    `rider: each charge shows its amount with a currency (${payAmount})`);
  await shot(rider, 'rider-trips-01-list');
  // The receipt: the detail view has to break the fare down, not only repeat the total.
  // Open the completed ride, not whichever card happens to be first: the newest entry can be a
  // cancelled trip, which has no fare to break down and no receipt to show.
  const paidCard = rider.locator('.ride-card')
    .filter({ has: rider.locator('.status[data-status=COMPLETED]') }).first();
  expect((await paidCard.count()) === 1, 'rider: the trips list holds the completed ride to open');
  await paidCard.click();
  // The detail renders as its ride and fare arrive, so wait for the breakdown rather than counting
  // the instant the click returns.
  await rider.waitForSelector('[data-testid=receipt-breakdown]', { timeout: 30000 });
  const breakdownLines = await rider.locator('[data-testid=receipt-breakdown] .line').count();
  expect(breakdownLines >= 3, `rider: the trip receipt breaks the fare down (${breakdownLines} lines)`);
  await shot(rider, 'rider-trips-02-receipt');

  await rider.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' });
  await rider.waitForSelector('.save', { timeout: 15000 });
  await rider.waitForTimeout(2500);
  rider.off('response', onProfileRes);
  for (const line of profileLoad) console.log('[profile-load] ' + line);
  const loadedName = (await rider.inputValue('input[formcontrolname=name]').catch(() => '')).trim();
  const loadedEmail = (await rider.inputValue('[data-testid=profile-email]').catch(() => '')).trim();
  expect(!!loadedName, `rider: the profile form is filled from the API (name="${loadedName}")`);
  expect(loadedEmail === RIDER.email, `rider: the profile shows the signed-in email (${loadedEmail})`);
  expect((await rider.locator('[data-testid=profile-load-error]').count()) === 0,
    'rider: the profile does not show a load error when the API answers');
  // Diagnostic, not a gate: opening the profile fires two identical reads in this entry order even
  // though both callers go through ensureLoaded, and that belongs to the profile work, not here.
  const meCalls = profileLoad.filter((l) => l.includes('/api/auth/profile/me')).length;
  console.log('[profile-load] profile reads on open: ' + meCalls);
  // A signed-in page fires several calls at once. The auth route is limited per client IP at 10/s
  // with a burst of 20, so measure what a normal burst actually gets instead of assuming.
  const burstStatuses = await rider.evaluate(async () => {
    const token = localStorage.getItem('rh.access_token');
    const calls = Array.from({ length: 10 }, () =>
      fetch('/api/auth/profile/me', { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.status).catch(() => 0));
    return Promise.all(calls);
  });
  const burst429 = burstStatuses.filter((s) => s === 429).length;
  console.log('[burst] 10 parallel profile reads -> ' + JSON.stringify(burstStatuses));
  expect(burst429 === 0, `rider: a normal burst of 10 parallel reads is not rate limited (429s: ${burst429})`);

  await rider.fill('input[formcontrolname=name]', 'Journey Rider Renamed');
  await rider.click('.save');
  await rider.waitForSelector('.saved', { timeout: 15000 });
  expect(true, 'rider: profile edit saved');
  await rider.waitForTimeout(500);
  await shot(rider, 'rider-12-profile');

  await rider.click('[data-testid=theme-toggle]');
  await rider.waitForTimeout(500);
  await shot(rider, 'rider-13-theme-toggled');
  await rider.click('[data-testid=lang-toggle]');
  await rider.waitForTimeout(800);
  const dir = await rider.evaluate(() => document.documentElement.dir || document.body.dir);
  expect(dir === 'rtl', `rider: Arabic switches layout to RTL (dir=${dir})`);
  const savedLanguage = await rider.evaluate(async () => {
    const token = localStorage.getItem('rh.access_token');
    const res = await fetch('/api/auth/profile/me', { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => null);
    return body?.data?.language;
  });
  expect(savedLanguage === 'ar', `email: the account remembers the Arabic choice (${savedLanguage})`);
  await shot(rider, 'rider-14-arabic-rtl');
  await noHScroll(rider, 'rider profile RTL');
  await rider.click('[data-testid=lang-toggle]');

  await rider.click('.logout');
  await rider.waitForURL(/\/login/, { timeout: 15000 });
  expect(true, 'rider: logout');
  await login(rider, RIDER, 'rider');
  expect(true, 'rider: login again');
  await shot(rider, 'rider-15-relogin');

  const VIEWPORTS = [[360, 640], [390, 844], [768, 1024], [1366, 768], [1440, 800], [1920, 1080]];
  for (const [w, h] of VIEWPORTS) {
    const tag = `${w}x${h}`;
    await rider.setViewportSize({ width: w, height: h });

    await rider.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
    await rider.waitForSelector('.locate-btn', { timeout: 20000 });
    await noHScroll(rider, `rider home ${tag}`);
    await tapTargets(rider, '.locate-btn, .bottom-nav a', `rider home ${tag}`);
    await rider.click('.locate-btn');
    await rider.waitForSelector('.hint-card >> text=Dropoff', { timeout: 15000 });
    await rider.waitForTimeout(1300);
    const b = await rider.locator('.map-host').boundingBox();
    await rider.mouse.click(b.x + b.width / 2 + Math.min(120, b.width / 4), b.y + b.height / 2 - 80);
    await rider.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 60000 });
    await rider.waitForTimeout(400);
    await shot(rider, `matrix-${tag}-vehicle-sheet`);
    await noOverlapWithNav(rider, '[data-testid=vehicle-continue]', `vehicle sheet ${tag}`);
    await tapTargets(rider, '[data-testid=vehicle-sheet] .tier, [data-testid=vehicle-sheet] .cta', `vehicle sheet ${tag}`, 40);
    await riderPickVehicle(rider);
    await rider.waitForTimeout(400);
    await shot(rider, `matrix-${tag}-rider-sheet`);
    await noOverlapWithNav(rider, '.sheet .cta', `rider sheet ${tag}`);
    await noHScroll(rider, `rider sheet ${tag}`);
    await tapTargets(rider, '.sheet .tier, .sheet .cta', `rider sheet ${tag}`, 40);
    const top = await rider.evaluate(() => document.querySelector('.sheet').getBoundingClientRect().top);
    expect(top >= 0, `rider sheet ${tag}: sheet top inside viewport (${Math.round(top)})`);

    await rider.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
    await rider.waitForSelector('.ride-card', { timeout: 20000 });
    await shot(rider, `matrix-${tag}-trips`);
    await noHScroll(rider, `trips ${tag}`);

    await rider.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' });
    await rider.waitForSelector('.logout', { timeout: 20000 });
    await rider.evaluate(() => document.querySelector('.content').scrollTo(0, 99999));
    await rider.waitForTimeout(300);
    await shot(rider, `matrix-${tag}-profile`);
    await noOverlapWithNav(rider, '.logout', `profile ${tag}`);
    await noHScroll(rider, `profile ${tag}`);
  }

  // The driver's request card is the screen a driver acts on, so it is opened on purpose and measured
  // at every size. Measuring it only when a pending offer happened to be up meant six layout checks
  // silently did not run on the run that merged the socket work.
  await requestStandardRide();
  await driver.waitForSelector('.request-card .cta', { timeout: 90000 });
  for (const [w, h] of VIEWPORTS) {
    const tag = `${w}x${h}`;
    await driver.setViewportSize({ width: w, height: h });
    await driver.waitForTimeout(500);
    await shot(driver, `matrix-${tag}-driver-home`);
    await noHScroll(driver, `driver home ${tag}`);
    await noOverlapWithNav(driver, '.request-card .cta', `driver request card ${tag}`);
  }
  await riderCancel();
  await driver.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('.stats', { timeout: 30000 });
  await settled(driver, () => /\d\.\d/.test(document.querySelector('.stats')?.textContent ?? ''), 'the driver rating is a figure');
  const driverStats = ((await driver.textContent('.stats').catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
  expect(/3\.0/.test(driverStats), `driver: profile shows the real rating average (${driverStats})`);
  await shot(driver, 'driver-16-profile-rating');

  await rider.evaluate(() => localStorage.setItem('rh.access_token', 'not.a.real.token'));
  await rider.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await rider.waitForTimeout(6000);
  expect(!/\/login/.test(rider.url()), 'rider: a bad access token with a valid refresh token recovers instead of signing out');

  await rider.evaluate(() => {
    localStorage.setItem('rh.access_token', 'not.a.real.token');
    localStorage.setItem('rh.refresh_token', 'also.not.real');
  });
  await rider.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await rider.waitForURL(/\/login/, { timeout: 45000 });
  expect(true, 'rider: with both tokens invalid the app returns to sign in');

  const NEW_PASS = 'NewPassword123!';
  // Reach the reset screen the way a person does, by clicking inside the running app rather
  // than reloading it. A reload hid the bug this covers: the notification sync kept running
  // after the session ended and its next poll signed the user out of the reset screen.
  await rider.click('#forgot-password');
  await rider.waitForURL(/forgot-password/, { timeout: 20000 });
  await rider.fill('#email', RIDER.email);
  await rider.click('button.submit');
  await rider.waitForURL(/reset-password/, { timeout: 30000 });
  expect(true, 'rider: forgot password reaches the reset screen');
  await rider.waitForTimeout(20000);
  expect(/reset-password/.test(rider.url()), 'rider: the reset screen stays put once the session has ended');
  const resetCode = await otpFor(RIDER.email);
  await rider.fill('#otp', resetCode);
  await rider.fill('#newPassword', NEW_PASS);
  await rider.click('button.submit');
  await rider.waitForSelector('text=/Password changed/', { timeout: 30000 });
  await rider.waitForURL(/\/login/, { timeout: 20000 });
  expect(true, 'rider: reset screen confirms the new password');
  await rider.fill('#email', RIDER.email);
  await rider.fill('#password', NEW_PASS);
  await rider.click('button.submit');
  await rider.waitForSelector('.bottom-nav', { timeout: 30000 });
  expect(true, 'rider: signs in with the password set through the reset screen');
  await shot(rider, 'rider-17-reset-signed-in');

  // No code path may end in a blank screen or a swallowed error. A driver must never be shown the
  // rider home while the role is unknown, and a failed driver profile call must be a state the
  // driver can read and retry, not an empty screen.
  const RIDER_MARKERS = '[data-testid=rider-map],[data-testid=rider-locate],[data-testid=pickup-search],[data-testid=destination-search],[data-testid=vehicle-sheet],[data-testid=trip-sheet]';
  const watchFirstPaint = (ctx) => ctx.addInitScript(({ markers }) => {
    const sightings = [];
    window.__riderSightings = sightings;
    const scan = () => {
      if (!document.body) return;
      const hit = document.querySelector(markers);
      const whereTo = (document.body.textContent || '').includes('Where to?');
      if (hit || whereTo) sightings.push({ marker: hit ? hit.getAttribute('data-testid') : null, whereTo, at: Math.round(performance.now()) });
    };
    scan();
    document.addEventListener('DOMContentLoaded', () => {
      scan();
      new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    });
    const timer = setInterval(scan, 20);
    setTimeout(() => clearInterval(timer), 40000);
  }, { markers: RIDER_MARKERS });

  const guardDriver = { name: 'Guard Driver', email: `gd_${TS}@e2e.test`, phone: '+201000000003' };
  const guardCtx = await mk({ width: 390, height: 844 });
  const guard = await guardCtx.newPage();
  await register(guard, guardDriver, 'DRIVER', 'guard');
  await guard.waitForSelector('[data-testid=driver-setup]', { timeout: 30000 });
  expect(true, 'guard: a new driver lands on the driver setup sheet');

  await watchFirstPaint(guardCtx);
  await guard.route('**/profile/me', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await guard.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await guard.waitForSelector('[data-testid=app-loading]', { timeout: 15000 });
  const waitStates = [];
  for (let i = 0; i < 4; i += 1) {
    waitStates.push(await guard.evaluate(() => ({
      loading: document.querySelectorAll('[data-testid=app-loading]').length,
      rider: document.querySelectorAll('[data-testid=rider-map]').length,
      whereTo: (document.body.textContent || '').includes('Where to?'),
    })));
    await guard.waitForTimeout(150);
  }
  await shot(guard, 'guard-01-loading');
  expect(waitStates.every((st) => st.loading === 1), `guard: the shell holds a neutral loading state while the profile is in flight (${JSON.stringify(waitStates)})`);
  expect(waitStates.every((st) => st.rider === 0 && !st.whereTo), 'guard: no rider screen while the role is still unknown');
  await guard.waitForSelector('[data-testid=driver-setup]', { timeout: 30000 });
  await guard.waitForTimeout(3000);
  const guardSightings = await guard.evaluate(() => window.__riderSightings || []);
  expect(guardSightings.length === 0, `guard: a driver session never paints the rider home, sampled from first paint (${JSON.stringify(guardSightings.slice(0, 3))})`);
  await guard.unroute('**/profile/me');
  await shot(guard, 'guard-02-driver-home');

  let driverMeFailed = 0;
  await guard.route('**/api/drivers/me', async (route) => {
    if (driverMeFailed === 0) {
      driverMeFailed += 1;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'driver profile unavailable' }) });
      return;
    }
    await route.continue();
  });
  await guard.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await guard.waitForSelector('[data-testid=driver-load-error]', { timeout: 30000 });
  const loadErrorText = ((await guard.textContent('[data-testid=driver-load-error]')) ?? '').trim();
  expect(loadErrorText.length > 20, `guard: a failed driver profile call shows a readable error ("${loadErrorText.slice(0, 120)}")`);
  expect(await guard.locator('[data-testid=driver-retry]').count() === 1, 'guard: the failed driver profile offers a retry');
  await shot(guard, 'guard-03-driver-error');
  await guard.click('[data-testid=driver-retry]');
  await guard.waitForSelector('[data-testid=driver-setup]', { timeout: 30000 });
  expect(true, 'guard: retry after the failed profile call reaches the driver setup sheet');
  await guard.unroute('**/api/drivers/me');
  await shot(guard, 'guard-04-driver-after-retry');

  // Control: the same sampling does catch the rider home in a rider session, so a clean driver run means something.
  await watchFirstPaint(riderCtx);
  await rider.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await rider.waitForSelector('.bottom-nav', { timeout: 30000 });
  await rider.waitForTimeout(2000);
  const controlSightings = await rider.evaluate(() => window.__riderSightings || []);
  expect(controlSightings.length > 0, `guard control: the same sampling catches the rider home in a rider session (${controlSightings.length} samples)`);

  // An identifier is a left-to-right run wherever it appears, in both languages. A phone number
  // with its plus, an email, a plate: the paragraph direction must not move the prefix.
  await rider.click('[data-testid=lang-toggle]');
  await rider.waitForTimeout(600);
  await rider.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' });
  await rider.waitForSelector('[data-testid=profile-phone]', { timeout: 30000 });
  // The field is in the DOM before the profile response fills it, so reading its value on existence
  // alone races the load and reports an empty string as a formatting failure. Wait for the value,
  // and still fail loudly if it never arrives.
  await rider.waitForFunction(
    () => {
      const field = document.querySelector('[data-testid=profile-phone]');
      return !!field && field.value.trim().length > 0;
    },
    null,
    { timeout: 15000 },
  );
  const ident = await rider.evaluate(() => {
    const phone = document.querySelector('[data-testid=profile-phone]');
    const email = document.querySelector('[data-testid=profile-email]');
    return {
      htmlDir: getComputedStyle(document.documentElement).direction,
      phoneDir: getComputedStyle(phone).direction,
      phoneValue: phone.value,
      emailDir: email ? getComputedStyle(email).direction : '',
    };
  });
  expect(ident.htmlDir === 'rtl', `identifiers: the profile page is Arabic and right-to-left (${ident.htmlDir})`);
  expect(ident.phoneDir === 'ltr', `identifiers: the phone field is a left-to-right run in Arabic (${ident.phoneDir})`);
  expect(ident.phoneValue === RIDER.phone, `identifiers: the phone keeps its prefix and digits in place ("${ident.phoneValue}")`);
  expect(ident.emailDir === 'ltr', 'identifiers: the email field is a left-to-right run in Arabic');
  await shot(rider, 'rider-18-profile-ar-identifiers');
  await rider.click('[data-testid=lang-toggle]');
  await rider.waitForTimeout(400);

  if (process.env.SHOT_TOUR === '1') {
    try {
      await rider.setViewportSize({ width: 1440, height: 800 });
      await driver.setViewportSize({ width: 1440, height: 800 });
      await driver.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
      await driver.waitForSelector('.sheet, .pill, .offline-btn', { timeout: 30000 });
      await driver.waitForTimeout(1500);
      if (await driver.locator('.offline-btn').count() === 0) {
        await driver.click('button:has-text("Go online")', { timeout: 20000 }).catch(() => {});
        await driver.waitForTimeout(3000);
        if (await driver.locator('[data-testid=driver-need-location]').count() > 0) {
          await driver.click('[data-testid=driver-locate]').catch(() => {});
          await driver.waitForSelector('[data-testid=loc-yes]', { timeout: 15000 }).catch(() => {});
          await driver.click('[data-testid=loc-yes]').catch(() => {});
          await driver.waitForTimeout(1000);
          await driver.click('button:has-text("Go online")', { timeout: 20000 }).catch(() => {});
          await driver.waitForTimeout(3000);
        }
      }
      expect(await driver.locator('.offline-btn').count() === 1, 'tour: the driver is online before the screenshots');
      const combos = [
        { lang: 'en', theme: 'light', tag: 'en-light' },
        { lang: 'en', theme: 'dark', tag: 'en-dark' },
        { lang: 'ar', theme: 'light', tag: 'ar-light' },
        { lang: 'ar', theme: 'dark', tag: 'ar-dark' },
      ];
      const prices = {};
      for (const combo of combos) {
        const label = (name) => `shot-${combo.tag}-${name}`;
        await rider.evaluate(({ lang, theme }) => {
          localStorage.setItem('rh.lang', lang);
          localStorage.setItem('rh.theme', theme);
          localStorage.removeItem('rh.access_token');
          localStorage.removeItem('rh.refresh_token');
        }, combo);

        await rider.goto(`${BASE}/forgot-password`, { waitUntil: 'domcontentloaded' });
        await rider.waitForSelector('#email', { timeout: 30000 });
        await rider.waitForTimeout(700);
        await shot(rider, label('forgot-password'));

        await rider.goto(`${BASE}/reset-password?email=${encodeURIComponent(RIDER.email)}`, { waitUntil: 'domcontentloaded' });
        await rider.waitForSelector('#otp', { timeout: 30000 });
        await rider.waitForTimeout(700);
        await shot(rider, label('reset-password'));

        await rider.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
        await rider.waitForSelector('#email', { timeout: 30000 });
        await rider.waitForTimeout(700);
        await shot(rider, label('sign-in'));

        await rider.fill('#email', RIDER.email);
        await rider.fill('#password', NEW_PASS);
        await rider.click('button.submit');
        await rider.waitForSelector('.bottom-nav', { timeout: 40000 });
        await rider.waitForTimeout(3000);
        await shot(rider, label('home'));

        await rider.click('.locate-btn');
        if (await rider.waitForSelector('[data-testid=loc-yes]', { timeout: 15000 }).catch(() => null)) {
          await rider.click('[data-testid=loc-yes]');
        }
        await rider.waitForSelector('.hint-card >> text=/Dropoff|الوجهة/', { timeout: 20000 });
        await rider.waitForTimeout(1500);
        await rider.fill('#destination-search', 'Tahrir');
        await rider.waitForSelector('.search-result', { timeout: 40000 });
        await rider.locator('.search-result').first().click();
        await rider.waitForSelector('[data-testid=dest-confirm]', { timeout: 15000 });
        await rider.waitForTimeout(1200);
        await rider.click('[data-testid=dest-confirm-btn]');
        await rider.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 60000 });
        await rider.waitForTimeout(2000);
        await shot(rider, label('vehicle-types'));

        for (const tier of ['MOTO', 'COMFORT', 'XL', 'PREMIUM', 'STANDARD']) {
          await rider.click(`[data-vehicle=${tier}]`);
          await rider.waitForFunction(() => { const b = document.querySelector('[data-testid=vehicle-continue]'); return b && !b.disabled; }, null, { timeout: 60000 });
          await rider.click('[data-testid=vehicle-continue]');
          await rider.waitForSelector('.tier-price strong', { timeout: 60000 });
          await rider.waitForTimeout(1500);
          prices[`${combo.tag}:${tier}`] = ((await rider.textContent('.tier-price')) ?? '').replace(/\s+/g, ' ').trim();
          if (tier !== 'STANDARD') {
            await rider.click('[data-testid=change-vehicle]');
            await rider.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 30000 });
            await rider.waitForTimeout(600);
          }
        }
        await shot(rider, label('request-sheet'));

        await rider.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
        await rider.waitForSelector('.locate-btn', { timeout: 30000 });
        await rider.click('[data-testid=bell]');
        await rider.waitForSelector('[data-testid=notif-panel]', { timeout: 20000 });
        // The panel opens empty and fills from the notifications request, so a count taken on mount
        // reads zero on a rider who does have notifications.
        await settled(rider, () =>
          document.querySelectorAll('[data-testid=notif-item]').length > 0 ||
          !!document.querySelector('.notif-empty'),
          'the notification panel finished loading');
        const shown = await rider.locator('[data-testid=notif-item]').count();
        expect(shown > 0, `tour ${combo.tag}: notification panel shows ${shown} notifications`);
        await shot(rider, label('notifications'));

        await rider.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
        await rider.waitForSelector('.ride-card', { timeout: 30000 });
        await rider.waitForTimeout(1500);
        await shot(rider, label('trips'));

        await rider.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' });
        await rider.waitForSelector('.stats', { timeout: 30000 });
        // The member-since month goes through the ldate pipe with no digit argument, so this is the
        // check that the pipe's default is Latin digits in Arabic rather than the locale's own.
        await settled(rider, () => (document.querySelectorAll('.stats .stat strong')[1]?.textContent ?? '').trim().length > 0,
          'the member-since line is filled');
        const memberSince = (await rider.locator('.stats .stat').nth(1).locator('strong').innerText()).trim();
        if (combo.lang === 'ar') {
          expect(!/[\u0660-\u0669\u06F0-\u06F9]/.test(memberSince), `tour ${combo.tag}: the member-since date renders Latin digits in Arabic (${memberSince})`);
        } else {
          expect(memberSince.length > 0, `tour ${combo.tag}: the profile shows the member-since month (${memberSince})`);
        }
        await rider.evaluate(() => document.querySelector('.content')?.scrollTo(0, 99999));
        await rider.waitForTimeout(800);
        await shot(rider, label('profile'));

        await driver.evaluate(({ lang, theme }) => {
          localStorage.setItem('rh.lang', lang);
          localStorage.setItem('rh.theme', theme);
        }, combo);
        await driver.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
        await driver.waitForSelector('.sheet, .pill, .offline-btn', { timeout: 30000 });
        await driver.waitForTimeout(1500);
        if (await driver.locator('[data-testid=go-offline]').count() === 0) {
          await driver.click('button.cta', { timeout: 10000 }).catch(() => {});
          await driver.waitForSelector('[data-testid=go-offline]', { timeout: 15000 }).catch(() => {});
        }
        for (let attempt = 0; attempt < 6; attempt++) {
          if (await driver.locator('[data-testid=driver-loc-bar] .lb-text[aria-expanded=true]').count() === 0) break;
          await driver.click('[data-testid=driver-loc-bar] .lb-text').catch(() => {});
          await driver.waitForTimeout(700);
        }
        await driver.waitForTimeout(1500);
        expect(await driver.locator('[data-testid=go-offline]').count() === 1, `tour ${combo.tag}: the driver screen shows the driver online`);
        await shot(driver, label('driver'));
      }
      const token = await rider.evaluate(() => localStorage.getItem('rh.access_token'));
      for (const tier of ['MOTO', 'STANDARD', 'COMFORT', 'XL', 'PREMIUM']) {
        const res = await rider.request.post(`${BASE}/api/pricing/estimate`, {
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          data: { vehicleType: tier, distanceKm: 10, durationMin: 20, pickupLat: 30.0444, pickupLng: 31.2357, dropoffLat: 30.0444, dropoffLng: 31.3400 },
        });
        const body = await res.json().catch(() => null);
        prices[`sample:${tier}`] = body?.data
          ? `${body.data.estimatedMinFare}-${body.data.estimatedMaxFare} ${body.data.currency}`
          : `HTTP ${res.status()} ${body?.code ?? ''}`.trim();
      }
      console.log('PRICE TABLE ' + JSON.stringify(prices));
    } catch (e) {
      problem('screenshot tour aborted: ' + e.message);
      await rider.screenshot({ path: `${SHOTS}/ABORT-tour.png` }).catch(() => {});
    }
  }

  // The screenshot tour leaves both pages in whatever language and theme it finished on, so put them
  // back to English and light before a flow whose controls are matched by their English labels.
  for (const p of [rider, driver]) {
    await p.evaluate(() => {
      localStorage.setItem('rh.lang', 'en');
      localStorage.setItem('rh.theme', 'light');
    });
    await p.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  }
  await rider.waitForSelector('.locate-btn', { timeout: 30000 });
  await driver.waitForSelector('.sheet, .pill, .offline-btn', { timeout: 30000 });
  // The shift is the server's state, not the tab's. A driver who reloads while online must come back
  // online, otherwise dispatch routes requests to a phone that says it is off duty and the rider sits
  // in "Finding your driver" until the offer expires.
  // The screen has to ask the server who the driver is before it can know their shift is still open,
  // so this waits for the answer instead of reading the first frame after the reload.
  const cameBackOnline = await driver.waitForSelector('[data-testid=go-offline]', { timeout: 30000 })
    .then(() => true).catch(() => false);
  expect(cameBackOnline,
    'driver: reloading the page keeps an online driver online, because the shift lives on the server');

  // Losing the service is not the same failure as losing the network: the client comes back to a
  // session that never existed, and nothing replays what happened while it was down. Restart
  // notification-service under a live rider, make a state change happen while it is down, and require
  // the rider's screen to be right afterwards.
  await requestStandardRide();
  await driver.waitForSelector('.request-card .cta', { timeout: 90000 });
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 30000 });
  await rider.waitForSelector('[data-testid=cancel-ride]', { timeout: 60000 });
  expect(true, 'restart: the rider is on an accepted ride before the service goes down');
  // Discovery decides when the 5xx rule can resume: the gateway keeps handing out the instance it
  // replaced until its own cache, its registry fetch and Eureka's snapshot have all rolled over. That
  // tail is measured here rather than guessed - three restarts, each timed from the restart to the last
  // notification 503 - and the section ends one stated margin after the longest of them.
  // Measured on main cb1cdac, three restarts in one run: 10.9s, 4.5s, 16.1s. The margin is 10s over the
  // longest of them, so the rule resumes after the slowest tail this run actually saw rather than after a
  // number picked in advance. Every run prints its own three tails.
  const RESTART_QUIET_MS = 12000;
  const RESTART_MARGIN_MS = 10000;
  const restartTails = [];
  const restartNotificationService = () => execSync(
    'docker compose -f ../docker-compose.yml -f ../docker-compose.e2e.yml restart notification-service',
    { stdio: 'inherit', timeout: 240000 });
  // Waits until the notification path has been quiet for RESTART_QUIET_MS and returns that tail in ms.
  const settleAndMeasure = async (since) => {
    const deadline = Date.now() + 150000;
    while (Date.now() < deadline) {
      const quietFrom = Math.max(lastNotifyFailureAt, since);
      if (Date.now() - quietFrom >= RESTART_QUIET_MS) break;
      await rider.waitForTimeout(1000);
    }
    const tail = Math.max(0, lastNotifyFailureAt - since);
    restartTails.push(tail);
    console.log(`RESTART TAIL ${restartTails.length}: ${(tail / 1000).toFixed(1)}s`);
    return tail;
  };

  mark('RESTART START');
  restartSection = true;
  const restartAt = Date.now();
  let restartOk = true;
  lastNotifyFailureAt = 0;
  try {
    restartNotificationService();
  } catch (e) {
    restartOk = false;
    problem('restart: the harness could not restart notification-service: ' + e.message);
  }
  mark('RESTART DONE');
  expect(restartOk, 'restart: notification-service was restarted under a live rider');
  await driver.click('button:has-text("Start trip")');
  await driver.waitForSelector('button:has-text("Complete trip")', { timeout: 30000 });
  expect(true, 'restart: the trip started while the rider was cut off from the notification service');
  const restartDeadline = Date.now() + 150000;
  let caughtUp = false;
  while (Date.now() < restartDeadline && !caughtUp) {
    caughtUp = await rider.evaluate(() => document.querySelectorAll('[data-testid=cancel-ride]').length === 0);
    if (!caughtUp) await rider.waitForTimeout(2000);
  }
  expect(caughtUp, `restart: the rider screen left the on-the-way state after the service came back (${((Date.now() - restartAt) / 1000).toFixed(0)}s)`);
  // Tail 1 comes from the restart above. Two more restarts measure the same gap again, because one
  // sample of a quantity with this much spread is not a number to build a suite on.
  await settleAndMeasure(restartAt);
  for (let i = 0; i < 2; i++) {
    const at = Date.now();
    lastNotifyFailureAt = 0;
    try {
      restartNotificationService();
    } catch (e) {
      problem('restart: the harness could not restart notification-service again: ' + e.message);
    }
    await settleAndMeasure(at);
  }
  const longestTail = Math.max(...restartTails);
  console.log(`RESTART TAILS: ${restartTails.map((t) => (t / 1000).toFixed(1) + 's').join(', ')}`
    + ` - settle ${(RESTART_MARGIN_MS / 1000).toFixed(0)}s margin on the longest`);
  // The section ends when the app is back, not when the process is. The rule resumes one margin after
  // the longest measured tail, so the settle follows the measurement instead of being guessed at.
  await rider.waitForTimeout(RESTART_MARGIN_MS);
  restartSection = false;
  await shot(rider, 'rider-13-after-restart');
  mark('RESTART CAUGHT UP');
  console.log(`SOCKET LOG (restart, last 30 of ${socketLog.length}):`);
  socketLog.slice(-30).forEach((l) => console.log(`  ${l}`));
  await driver.click('button:has-text("Complete trip")').catch(() => {});
  await driver.waitForSelector('text=Trip completed', { timeout: 60000 }).catch(() => {});

  // A driver whose app stopped talking is not available, and nobody has to write them offline for
  // that to be true. The tab goes away without going offline: dispatch must stop offering to it, and
  // the same driver must be back the moment their app pings again.
  await driver.click('button:has-text("Back online")').catch(() => {});
  await driver.waitForSelector('[data-testid=go-offline]', { timeout: 30000 });
  await driver.goto('about:blank');
  mark('GHOST START');
  // The window is the production 90 s on purpose: shortening it for the test would leave the value
  // that actually ships unproven, and the API-level suite seeds a driver with a single location
  // update, so a short window made that suite refuse its own ride.
  await rider.waitForTimeout(95000);
  const ghostToken = await rider.evaluate(() => localStorage.getItem('rh.access_token'));
  const ghostRes = await rider.request.post(`${BASE}/api/rides/request`, {
    headers: { Authorization: `Bearer ${ghostToken}`, 'Content-Type': 'application/json' },
    data: {
      pickupLat: 30.0444, pickupLng: 31.2357, dropoffLat: 30.0444, dropoffLng: 31.2400,
      vehicleType: 'STANDARD', searchRadiusKm: 10,
    },
  });
  const ghostBody = await ghostRes.json().catch(() => null);
  expect(ghostRes.status() === 503 || ghostBody?.code === 'RIDE_NO_DRIVER_AVAILABLE',
    `dispatch: a driver whose app went silent is not offered the ride (${ghostRes.status()} ${ghostBody?.code ?? ''})`);
  await driver.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await driver.waitForSelector('[data-testid=go-offline]', { timeout: 30000 });
  await rider.waitForTimeout(7000);
  await requestStandardRide();
  await driver.waitForSelector('.request-card .cta', { timeout: 90000 });
  expect(true, 'dispatch: the same driver receives the next offer once their app pings again');
  await riderCancel();

  // The admin console, against the real services. The only walker it had was written for the mock
  // backend and never ran in CI, so no operator had ever signed in to the real stack.
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const admin = await adminCtx.newPage();
  watch(admin, 'admin');
  await admin.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  // The way he hit it: a token from an earlier session is still in the browser. The interceptor
  // used to overwrite the password-change token with it, auth-service refused the call with a 401,
  // the 401 path read that as a dead session, and the screen dropped to /login with no error.
  await admin.evaluate(() => {
    localStorage.setItem('rh.access_token', 'stale.token.from.an.earlier.session');
    localStorage.removeItem('rh.refresh_token');
  });
  await admin.reload({ waitUntil: 'domcontentloaded' });
  await admin.fill('#email', ADMIN.email);
  await admin.fill('#password', ADMIN.password);
  await admin.click('button.submit');
  await admin.waitForTimeout(2500);
  if (/change-password/.test(admin.url())) {
    expect(true, 'admin: a seeded operator lands on the forced password change');
    await admin.fill('#current', ADMIN.password);
    await admin.fill('#next', ADMIN.next);
    await admin.click('[data-testid=change-password-submit]');
    await admin.waitForTimeout(2500);
    expect(!/\/login/.test(admin.url()),
      `admin: the password change goes through with a stale token in the browser (${admin.url()})`);
    expect((await admin.locator('[data-testid=change-password-card]').count()) === 0,
      'admin: the forced change screen closes after the change is accepted');
  }
  await admin.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
  await admin.waitForSelector('[data-testid=admin-tab-rides]', { timeout: 30000 });
  expect(true, 'admin: a seeded operator signs in to the real stack and the console opens');
  // The overview draws a loading line until the stats arrive, so the figures are waited for rather
  // than read the instant the console opens.
  await settled(admin, () => document.querySelectorAll('.page .card .value').length >= 3,
    'admin: the overview finishes loading its figures');
  const overviewValues = (await admin.locator('.page .card .value').allInnerTexts()).map((v) => v.trim()).filter(Boolean);
  const overviewNumbers = overviewValues.map((v) => Number(v.replace(/[^\d.]/g, '')));
  expect(overviewValues.length >= 3 && overviewValues.every((v) => /\d/.test(v)),
    `admin: the overview renders real figures (${overviewValues.slice(0, 4).join(', ')})`);
  // Zeros on a database with rides would be a console that renders and reports nothing.
  expect(overviewNumbers.some((n) => Number.isFinite(n) && n > 0),
    `admin: the overview's figures are not all zero (${overviewValues.slice(0, 4).join(', ')})`);
  await admin.screenshot({ path: `${SHOTS}/admin-01-overview-1280.png` });

  await admin.click('[data-testid=admin-tab-rides]');
  await admin.waitForSelector('[data-testid=rides-list]', { timeout: 30000 });
  const adminRides = await admin.locator('[data-testid=rides-list] a.row').count();
  expect(adminRides >= 4, `admin: the rides list shows the rides this journey made (${adminRides})`);
  await admin.screenshot({ path: `${SHOTS}/admin-02-rides-1280.png` });

  if (paidRideId) {
    await admin.fill('[data-testid=filter-search]', paidRideId);
    await admin.click('[data-testid=filter-apply]');
    await admin.waitForTimeout(1200);
    const found = await admin.locator('[data-testid=rides-list] a.row').count();
    expect(found === 1, `admin: searching the ride the rider paid returns exactly it (${found})`);
    await admin.locator('[data-testid=rides-list] a.row').first().click();
    await admin.waitForSelector('[data-testid=ride-id]', { timeout: 30000 });
    // The detail renders while the list is still animating out, so a shot taken on the first frame
    // stacks the two views and reads as an overlap that is not there.
    await admin.waitForFunction(() => !document.querySelector('[data-testid=rides-list]'), null, { timeout: 15000 }).catch(() => {});
    await admin.waitForTimeout(400);
    const adminFare = (await admin.locator('[data-testid=ride-fare]').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    const paidNum = (riderPaidText.match(/[\d.]+/) ?? [''])[0];
    expect(!!paidNum && adminFare.includes(paidNum),
      `admin: the ride detail carries the fare the rider actually paid (${adminFare} vs ${riderPaidText})`);
    const steps = await admin.locator('[data-testid=ride-timeline] li').count();
    expect(steps >= 3, `admin: the ride detail shows the status timeline (${steps})`);
    await admin.screenshot({ path: `${SHOTS}/admin-03-ride-detail-1280.png` });
  }

  await admin.goto(`${BASE}/admin/money`, { waitUntil: 'domcontentloaded' });
  await admin.waitForSelector('[data-testid=money-commission-current]', { timeout: 30000 });
  const commission = (await admin.locator('[data-testid=money-commission-current]').innerText()).replace(/\s+/g, ' ').trim();
  expect(/\d/.test(commission), `admin: the money screen states the live commission (${commission})`);
  await admin.screenshot({ path: `${SHOTS}/admin-04-money-1280.png` });

  // The console in Arabic, right to left, and at phone width.
  await admin.evaluate(() => { localStorage.setItem('rh.lang', 'ar'); localStorage.setItem('rh.theme', 'dark'); });
  await admin.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
  await admin.waitForSelector('[data-testid=admin-tab-rides]', { timeout: 30000 });
  const adminDir = await admin.evaluate(() => document.documentElement.dir || document.body.dir);
  expect(adminDir === 'rtl', `admin: the console renders right to left in Arabic (${adminDir})`);
  await admin.screenshot({ path: `${SHOTS}/admin-05-overview-ar-dark-1280.png` });
  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.waitForTimeout(700);
  await admin.screenshot({ path: `${SHOTS}/admin-06-overview-ar-dark-390.png` });
  const adminHScroll = await admin.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  expect(!adminHScroll, 'admin: the console does not scroll sideways at phone width');
} catch (e) {
  problem('journey aborted: ' + e.message);
  for (const p of browser.contexts().flatMap((c) => c.pages())) {
    await p.screenshot({ path: `${SHOTS}/ABORT-${Math.random().toString(36).slice(2, 6)}.png` }).catch(() => {});
  }
}
await browser.close();
// This is the suite CI actually runs, so it needs the guard the mock harness already has: without it
// a merge can delete assertions and still report zero problems, which happened twice tonight.
// The floor is what a full run reports with the journey's own seed. Raise it when you add checks;
// never lower it to make a merge pass.
const MIN_CHECKS = 189;
const ran = passed.length + problems.length;
if (ran < MIN_CHECKS) {
  problems.push(`the journey ran ${ran} checks but the trunk runs ${MIN_CHECKS} - assertions were lost in a merge`);
}
console.log(`\nJOURNEY SUMMARY: ${passed.length} checks passed, ${problems.length} problems (${ran} checks, floor ${MIN_CHECKS})`);
problems.forEach((p) => console.log(' - ' + p));
process.exit(problems.length ? 1 : 0);
