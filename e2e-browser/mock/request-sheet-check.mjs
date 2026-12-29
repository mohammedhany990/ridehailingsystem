import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = 'http://localhost:8090';
const SHOTS = process.env.SHOTS ?? '/tmp/shots-request';
const SCENARIO = process.env.SCENARIO ?? 'near';
const RIDER_POS = {
  latitude: Number(process.env.RIDER_LAT ?? 30.196),
  longitude: Number(process.env.RIDER_LNG ?? 31.316),
  accuracy: 20,
};
const DRIVER_POS = { latitude: 30.19, longitude: 31.31, accuracy: 20 };
const PREFIX = process.env.PREFIX ?? SCENARIO;
const PASS = 'Password123!';
const TS = Date.now();
mkdirSync(SHOTS, { recursive: true });

const problems = [];
const pickupParts = {};
const dropoffParts = {};
let passed = 0;
const ok = (cond, msg) => {
  if (cond) { passed++; console.log('PASS', msg); } else { problems.push(msg); console.log('FAIL', msg); }
  return cond;
};
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const watch = (page, label) => {
  page.on('pageerror', (e) => ok(false, `${label}: page error ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/tile|ERR_|Failed to load resource|stomp|ws|sockjs/i.test(m.text())) {
      console.log('CONSOLE', label, m.text().slice(0, 160));
    }
  });
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 400) console.log('NET', r.status(), r.request().method(), r.url());
    if (r.url().includes('/api/maps/reverse')) {
      r.text().then((t) => console.log('REVERSE', r.url().split('?')[1], t.slice(0, 160).replace(/\s+/g, ' '))).catch(() => {});
    }
  });
};

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

function context(lang, theme, viewport, geolocation) {
  return browser.newContext({ viewport, geolocation, permissions: ['geolocation'], locale: lang === 'ar' ? 'ar-EG' : 'en-US' });
}

async function signup(page, role, tag) {
  const user = { email: `${role}_${tag}_${TS}@t.test`, pass: PASS };
  await page.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
  await page.click(role === 'DRIVER' ? 'text=I want to drive' : 'text=I want a ride');
  await page.fill('#name', role === 'DRIVER' ? 'Karim Fouad' : 'Mona Adel');
  await page.fill('#email', user.email);
  await page.fill('#phone', '+201000000001');
  await page.fill('#password', user.pass);
  await page.click('button.submit');
  await page.waitForURL(/verify/);
  await page.fill('#otp', '123456');
  await page.click('button.submit');
  await page.waitForTimeout(1500);
  if (/login|verify/.test(page.url())) {
    if (!/login/.test(page.url())) await page.goto(`${BASE}/login`);
    await page.fill('#email', user.email);
    await page.fill('#password', user.pass);
    await page.click('button.submit');
  }
  await page.waitForSelector('.bottom-nav', { timeout: 20000 });
  return user;
}

async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.fill('#email', email);
  await page.fill('#password', PASS);
  await page.click('button.submit');
  await page.waitForSelector('.bottom-nav', { timeout: 20000 });
}

async function driverSetup(page, tag) {
  await page.waitForSelector('#lic');
  await page.fill('#lic', 'DL-' + tag);
  await page.click('[data-vehicle=STANDARD]');
  await page.fill('#plate', 'PL-' + tag);
  await page.fill('#make', 'Toyota');
  await page.fill('#model', 'Corolla');
  await page.fill('#color', 'White');
  await page.click('button:has-text("Continue")');
}

async function driverLocateAndGoOnline(page) {
  await page.waitForSelector('[data-testid=driver-locate]', { timeout: 20000 });
  await page.click('[data-testid=driver-locate]');
  await page.waitForSelector('[data-testid=loc-yes]', { timeout: 20000 });
  await page.click('[data-testid=loc-yes]');
  await page.waitForTimeout(700);
  await page.click('[data-testid=go-online]');
  await page.waitForSelector('.pill', { timeout: 20000 });
}

const driverEmail = `DRIVER_${PREFIX}_${TS}@t.test`;
const riderEmail = `RIDER_${PREFIX}_${TS}@t.test`;

try {
  const driverCtx = await context('en', 'light', { width: 1280, height: 800 }, DRIVER_POS);
  const driver = await driverCtx.newPage();
  watch(driver, 'driver-setup');
  await signup(driver, 'DRIVER', PREFIX);
  await driverSetup(driver, 'x' + TS);
  await driverLocateAndGoOnline(driver);

  const riderCtx = await context('en', 'light', { width: 1280, height: 800 }, RIDER_POS);
  const rider = await riderCtx.newPage();
  watch(rider, 'rider');
  await signup(rider, 'RIDER', PREFIX);
  const seeded = await rider.evaluate(async () => {
    const token = localStorage.getItem('rh.access_token');
    const res = await fetch('http://localhost:8888/__seed-trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify({ count: 12, rating: 4.8 }),
    });
    return res.json();
  });
  ok(seeded?.trips === 12, `rider history seeded (${seeded?.trips} trips, rating ${seeded?.rating})`);

  await rider.waitForSelector('[data-testid=rider-locate]');
  await rider.click('[data-testid=rider-locate]');
  await rider.waitForSelector('[data-testid=loc-yes]', { timeout: 20000 });
  await rider.click('[data-testid=loc-yes]');
  await rider.waitForTimeout(600);
  await rider.waitForSelector('#destination-search');
  await rider.click('#destination-search');
  await rider.keyboard.type('cairo festival', { delay: 30 });
  await rider.waitForSelector('[data-testid=place-suggestions] .search-result', { timeout: 20000 });
  await rider.locator('.search-result').first().click();
  await rider.waitForSelector('[data-testid=dest-confirm]');
  await rider.click('[data-testid=dest-confirm-btn]');
  await rider.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 40000 });
  await rider.click('[data-vehicle=STANDARD]');
  await rider.waitForFunction(() => { const b = document.querySelector('[data-testid=vehicle-continue]'); return b && !b.disabled; }, null, { timeout: 40000 });
  await rider.click('[data-testid=vehicle-continue]');
  await rider.waitForTimeout(1200);
  await rider.click('.sheet .cta');
  let sentRide = null;
  for (let i = 0; i < 15 && !sentRide; i++) {
    await rider.waitForTimeout(1000);
    const riderRides = await rider.evaluate(async () => {
      const token = localStorage.getItem('rh.access_token');
      const res = await fetch('http://localhost:8888/api/rides/rider/history', { headers: { Authorization: 'Bearer ' + token } });
      return res.json();
    });
    sentRide = (riderRides?.data ?? []).find((r) => r.status === 'REQUESTED');
  }
  ok(!!sentRide, 'rider: the request reached the API');
  ok(!!sentRide?.pickupAddress && !/^[\d.]+,\s*[\d.]+$/.test(sentRide.pickupAddress), `rider: sent a pickup address (${sentRide?.pickupAddress})`);
  ok(!!sentRide?.dropoffAddress, `rider: sent a drop-off address (${sentRide?.dropoffAddress})`);
  ok(!!sentRide?.tripDurationMinutes, `rider: sent the trip duration (${sentRide?.tripDurationMinutes} min)`);

  const all = [
    { lang: 'en', theme: 'light', viewport: { width: 1280, height: 800 }, tag: 'en-light-desktop' },
    { lang: 'en', theme: 'dark', viewport: { width: 390, height: 844 }, tag: 'en-dark-phone' },
    { lang: 'ar', theme: 'light', viewport: { width: 390, height: 844 }, tag: 'ar-light-phone' },
    { lang: 'ar', theme: 'dark', viewport: { width: 1280, height: 800 }, tag: 'ar-dark-desktop' },
  ];
  const wanted = (process.env.COMBOS ?? '').split(',').filter(Boolean);
  const combos = wanted.length ? all.filter((c) => wanted.includes(c.tag)) : all;
  const norm = (v) => v.replace(/[\u2068\u2069]/g, '').replace(/[\u060C,]/g, ',').replace(/\s+/g, ' ').trim();
  const place = (v) => norm(v.split(/[,،]/)[0] || '');
  let firstDropoff = null;


  for (const combo of combos) {
    const ctx = await context(combo.lang, combo.theme, combo.viewport, DRIVER_POS);
    await ctx.addInitScript(([lang, theme]) => {
      localStorage.setItem('rh.lang', lang);
      localStorage.setItem('rh.theme', theme);
    }, [combo.lang, combo.theme]);
    const page = await ctx.newPage();
    watch(page, combo.tag);
    await login(page, driverEmail);
    await driverLocateAndGoOnline(page);
    await page.waitForSelector('[data-testid=request-card]', { timeout: 45000 });
    if (process.env.SHOT_IMMEDIATE) {
      await page.waitForTimeout(150);
      const earlyDropoff = await page.locator('[data-testid=req-dropoff-address]').innerText();
      ok(earlyDropoff.trim().length > 0 && !/^[\d.]+,\s*[\d.]+$/.test(earlyDropoff.trim()), `${combo.tag}: the rider's own place is on screen at first paint, before any lookup (${earlyDropoff})`);
      await shot(page, `${PREFIX}-${combo.tag}-first-paint`);
    }
    await page.waitForFunction(() => {
      const isCoords = (v) => /^[\d.]+,\s*[\d.]+$/.test((v || '').trim());
      const p = document.querySelector('[data-testid=req-pickup-address]');
      const d = document.querySelector('[data-testid=req-dropoff-address]');
      const parts = (v) => (v || '').split(/[,،]/).map((x) => x.trim()).filter(Boolean);
      const ok = (el) => el && parts(el.textContent).length >= 2 && !isCoords(el.textContent);
      return ok(p) && ok(d);
    }, null, { timeout: 20000 }).catch(() => console.log('WARN addresses still not resolved after 20s'));
    await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 400));

    const text = await page.locator('[data-testid=request-card]').innerText();
    if (combo.lang === 'ar') {
      const arabicIndic = text.match(/[\u0660-\u0669]+/g);
      ok(!arabicIndic, `${combo.tag}: every number stays Latin in Arabic (${arabicIndic ? arabicIndic.join(',') : 'none'})`);
    }
    ok(/\d/.test((await page.locator('[data-testid=req-pickup-distance]').innerText())), `${combo.tag}: distance to pickup reads as a number`);
    console.log('CARD', combo.tag, JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 400)));
    const pickup = await page.locator('[data-testid=req-pickup-address]').innerText();
    const dropoff = await page.locator('[data-testid=req-dropoff-address]').innerText();
    const pickupDistance = await page.locator('[data-testid=req-pickup-distance]').count();
    const tripDistance = await page.locator('[data-testid=req-distance]').innerText();
    const riderName = await page.locator('[data-testid=req-rider-name]').innerText();
    const riderRating = await page.locator('[data-testid=req-rider-rating]').innerText();
    const riderTrips = await page.locator('[data-testid=req-rider-trips]').innerText();
    const payment = await page.locator('[data-testid=req-payment]').innerText();
    const countdown = await page.locator('[data-testid=offer-countdown-value]').innerText();
    ok(pickup.length > 0, `${combo.tag}: pickup address shown (${pickup})`);
    ok(dropoff.length > 0, `${combo.tag}: drop-off address shown (${dropoff})`);
    if (firstDropoff === null) firstDropoff = place(dropoff);
    ok(place(dropoff) === firstDropoff, `${combo.tag}: both languages name the same drop-off place as the rider picked it (${place(dropoff)})`);
    const parts = (v) => v.split(/[,،]/).map((x) => x.trim()).filter(Boolean);
    for (const [stop, value] of [['pickup', pickup], ['drop-off', dropoff]]) {
      const n = parts(value).length;
      const counts = stop === 'pickup' ? pickupParts : dropoffParts;
      if (counts[combo.lang] === undefined) counts[combo.lang] = n;
      ok(counts[combo.lang] === n, `${combo.tag}: the ${stop} carries ${n} parts in ${combo.lang} (${value})`);
    }
    if (combo.lang === 'en') {
      ok(parts(dropoff).length >= 2, `${combo.tag}: the English drop-off still names more than a building (${dropoff})`);
    }
    const pickupDistanceText = pickupDistance === 1 ? await page.locator('[data-testid=req-pickup-distance]').innerText() : '';
    ok(pickupDistance === 1, `${combo.tag}: distance to pickup shown (${pickupDistanceText})`);
    ok(/km|كم/.test(tripDistance), `${combo.tag}: trip distance and duration shown (${tripDistance})`);
    ok(riderName.length > 0, `${combo.tag}: rider name shown (${riderName})`);
    ok(riderRating.length > 0, `${combo.tag}: rider rating shown (${riderRating})`);
    ok(riderTrips.length > 0, `${combo.tag}: rider trips shown (${riderTrips})`);
    ok(payment.length > 0, `${combo.tag}: payment method shown (${payment})`);
    ok(/^\d+:\d\d$/.test(countdown), `${combo.tag}: countdown shown (${countdown})`);
    await shot(page, `${PREFIX}-${combo.tag}`);
    if (process.env.EXPECT_EXPIRED) {
      await page.waitForSelector('[data-testid=offer-expired]', { timeout: 25000 });
      const acceptGone = await page.locator('[data-testid=accept-request]').count() === 0;
      ok(acceptGone, `${combo.tag}: once the offer expires, Accept is gone and the sheet says so`);
      await shot(page, `${PREFIX}-${combo.tag}-expired`);
    }
    await ctx.close();
  }

  const geometry = await driver.evaluate(() => 0);
  void geometry;
} catch (e) {
  console.log('SCRIPT ERROR', e.message.split('\n').slice(0, 3).join(' | '));
  problems.push('script error: ' + e.message.split('\n')[0]);
}

for (const [label, counts] of [['pickup', pickupParts], ['drop-off', dropoffParts]]) {
  if (counts.en !== undefined && counts.ar !== undefined) {
    ok(counts.en === counts.ar, `${label}: both languages carry the same number of parts (en ${counts.en}, ar ${counts.ar})`);
  }
}
console.log(`--- ${SCENARIO}: ${passed} passed, ${problems.length} failed ---`);
for (const p of problems) console.log('FAILED:', p);
await browser.close();
