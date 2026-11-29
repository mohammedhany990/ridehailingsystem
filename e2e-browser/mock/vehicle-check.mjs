import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
const BASE = 'http://localhost:8090';
const SHOTS = process.env.SHOTS ?? '/tmp/shots';
mkdirSync(SHOTS, { recursive: true });
const TS = Date.now();
const LIAR = { latitude: 30.3125, longitude: 31.3176, accuracy: 20 };
const problems = []; let passed = 0;
const ok = (c, m) => { if (c) { passed++; console.log('PASS', m); } else { problems.push(m); console.log('FAIL', m); } return c; };
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const mk = (w = 1280, h = 800) => b.newContext({ viewport: { width: w, height: h }, geolocation: LIAR, permissions: ['geolocation'] });
const watch = (p, l) => { p.on('pageerror', (e) => ok(false, `${l}: page error ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/tile|ERR_|Failed to load resource|stomp|ws|sockjs/i.test(m.text())) console.log('CONSOLE', l, m.text().slice(0, 160)); }); };

async function signup(p, role, n) {
  const u = { email: `${role}_${n}_${TS}@t.test`, pass: 'Password123!' };
  await p.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
  await p.click(role === 'DRIVER' ? 'text=I want to drive' : 'text=I want a ride');
  await p.fill('#name', role + ' ' + n); await p.fill('#email', u.email); await p.fill('#phone', '+201000000001'); await p.fill('#password', u.pass);
  await p.click('button.submit'); await p.waitForURL(/verify/);
  await p.fill('#otp', '123456'); await p.click('button.submit'); await p.waitForTimeout(1500);
  if (/login|verify/.test(p.url())) { if (!/login/.test(p.url())) await p.goto(`${BASE}/login`); await p.fill('#email', u.email); await p.fill('#password', u.pass); await p.click('button.submit'); }
  await p.waitForSelector('.bottom-nav', { timeout: 15000 });
  return u;
}
async function driverSetup(p, type = 'STANDARD', tag = Date.now()) {
  await p.waitForSelector('#lic');
  await p.fill('#lic', 'DL-' + tag);
  await p.click(`[data-vehicle=${type}]`);
  await p.fill('#plate', 'PL-' + tag);
  await p.fill('#make', 'Toyota');
  await p.fill('#model', 'Corolla');
  await p.fill('#color', 'White');
  await p.click('button:has-text("Continue")');
}

async function riderPickVehicle(p, type = 'STANDARD') {
  await p.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 60000 });
  await p.click(`[data-vehicle=${type}]`);
  await p.waitForFunction(() => { const b = document.querySelector('[data-testid=vehicle-continue]'); return b && !b.disabled; }, null, { timeout: 60000 });
  await p.click('[data-testid=vehicle-continue]');
  await p.waitForFunction(() => document.querySelectorAll('.tier-price strong').length >= 1, null, { timeout: 60000 });
}

const tilesLoaded = (p) => p.evaluate(() => document.querySelectorAll('.leaflet-tile-loaded').length);
const mapCoversViewport = (p) => p.evaluate(() => { const m = document.querySelector('.leaflet-container').getBoundingClientRect(); const t = [...document.querySelectorAll('.leaflet-tile-loaded')].map((x) => x.getBoundingClientRect()); const minX = Math.min(...t.map((r) => r.left)), maxX = Math.max(...t.map((r) => r.right)), minY = Math.min(...t.map((r) => r.top)), maxY = Math.max(...t.map((r) => r.bottom)); return { w: m.width, h: m.height, cover: (Math.min(maxX, m.right) - Math.max(minX, m.left)) / m.width, coverY: (Math.min(maxY, m.bottom) - Math.max(minY, m.top)) / m.height, n: t.length }; });



const LATIN = (t) => [...new Set((t.match(/[A-Za-z][A-Za-z']{3,}/g) ?? []).filter((w) => !/^(Ryde|Stripe|Brave|Chrome|Firefox|Safari|Linux|CVC|test|rider|driver|RIDER|DRIVER|Card|EGP|Payment|Toyota|Corolla|White|Honda|Vespa|Black|XL|PL|Leaflet|OpenStreetMap|contributors)$/i.test(w)))];
const inside = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 1 && (!nav || r.bottom <= nav.top + 1); }, sel);

async function riderToVehicleStep(rider) {
  await rider.waitForSelector('[data-testid=rider-locate]'); await rider.waitForTimeout(1200);
  if (await rider.locator('#destination-search').count() === 0) {
    await rider.click('[data-testid=rider-locate]'); await rider.waitForSelector('[data-testid=loc-yes]'); await rider.click('[data-testid=loc-yes]');
  }
  await rider.waitForSelector('#destination-search'); await rider.click('#destination-search'); await rider.keyboard.type('tahrir', { delay: 40 });
  await rider.waitForSelector('.search-result'); await rider.locator('.search-result').first().click();
  await rider.waitForSelector('[data-testid=dest-confirm-btn]'); await rider.click('[data-testid=dest-confirm-btn]');
  await rider.waitForSelector('[data-testid=vehicle-sheet] .tier');
}

try {
  const dc = await mk(390, 844); const driver = await dc.newPage(); driver.setDefaultTimeout(12000); watch(driver, 'driver');
  const rc = await mk(390, 844); const rider = await rc.newPage(); rider.setDefaultTimeout(15000); watch(rider, 'rider');
  await signup(driver, 'DRIVER', 3); await signup(rider, 'RIDER', 3);

  // ---------- DRIVER REGISTRATION ----------
  await driver.waitForSelector('#lic');
  await shot(driver, 'v01-driver-setup-empty');
  ok(await driver.locator('.vt').count() === 5, 'driver setup: five vehicle types offered');
  ok(await driver.locator('.vt[aria-checked=true]').count() === 0, 'driver setup: no type preselected, the driver must choose');
  ok(await driver.locator('.setup-sheet button.cta').isDisabled(), 'driver setup: Continue disabled when empty');
  await driver.fill('#lic', 'DL-' + TS); await driver.fill('#plate', 'PL-' + TS); await driver.fill('#make', 'Honda'); await driver.fill('#model', 'Vespa'); await driver.fill('#color', 'Black');
  ok(await driver.locator('.setup-sheet button.cta').isDisabled(), 'driver setup: still disabled without a vehicle type');
  await driver.click('[data-vehicle=MOTO]'); await driver.waitForTimeout(200);
  ok(await driver.locator('.vt[data-vehicle=MOTO][aria-checked=true]').count() === 1, 'driver setup: choosing a type selects it');
  ok(!(await driver.locator('.setup-sheet button.cta').isDisabled()), 'driver setup: Continue enabled once everything is filled');
  await shot(driver, 'v02-driver-setup-filled');
  ok(await inside(driver, '.setup-sheet button.cta') || await driver.evaluate(() => { const s = document.querySelector('.setup-sheet'); return s.scrollHeight > s.clientHeight; }), 'driver setup 390x844: form fits or scrolls');
  await driver.click('.setup-sheet button.cta');
  await driver.waitForSelector('[data-testid=my-vehicle]');
  const mv = await driver.textContent('[data-testid=my-vehicle]');
  ok(/Motorbike/.test(mv) && /Honda Vespa/.test(mv), 'driver: offline screen shows the registered vehicle: ' + mv.replace(/\s+/g, ' ').trim());
  await shot(driver, 'v03-driver-offline-vehicle');
  // reload keeps it (comes from the profile)
  await driver.reload({ waitUntil: 'networkidle' }); await driver.waitForSelector('[data-testid=my-vehicle]');
  ok(true, 'driver: vehicle still there after reload');
  // edit the vehicle type
  await driver.click('[data-testid=my-vehicle]');
  await driver.waitForSelector('.setup-sheet');
  ok(await driver.locator('#plate').count() === 0 && await driver.locator('#lic').count() === 0, 'driver edit: plate and license are not asked again');
  ok(await driver.locator('.vt[data-vehicle=MOTO][aria-checked=true]').count() === 1, 'driver edit: current type preselected');
  await driver.click('[data-vehicle=COMFORT]'); await shot(driver, 'v04-driver-edit');
  await driver.click('.setup-sheet button.cta');
  await driver.waitForSelector('[data-testid=my-vehicle]');
  ok(/Comfort/.test(await driver.textContent('[data-testid=my-vehicle]')), 'driver edit: type changed to Comfort');
  await driver.click('[data-testid=my-vehicle]'); await driver.click('[data-vehicle=MOTO]'); await driver.click('.setup-sheet button.cta');
  await driver.waitForSelector('[data-testid=my-vehicle]');
  // go online at a known place
  await driver.waitForTimeout(1200);
  await driver.click('[data-testid=driver-locate]'); await driver.waitForSelector('[data-testid=loc-yes]'); await driver.click('[data-testid=loc-yes]');
  await driver.click('button:has-text("Go online")'); await driver.waitForSelector('.pill');
  ok(true, 'driver: online as a motorbike');

  // ---------- RIDER: choose vehicle first ----------
  await riderToVehicleStep(rider);
  await rider.waitForTimeout(800);
  await shot(rider, 'v05-rider-vehicle-step');
  ok(await rider.locator('[data-testid=vehicle-sheet] .tier').count() === 5, 'rider: vehicle step lists 5 types');
  ok(await rider.locator('.tier-price').count() === 0, 'rider: no fares before choosing a vehicle');
  ok(await rider.locator('[data-vehicle=STANDARD][aria-checked=true]').count() === 1, 'rider: Standard car is the default highlighted choice');
  ok(await inside(rider, '[data-testid=vehicle-continue]'), 'rider 390x844: Continue button visible above the nav');
  const small = await rider.evaluate(() => [...document.querySelectorAll('[data-testid=vehicle-sheet] .tier')].filter((e) => e.getBoundingClientRect().height < 44).length);
  ok(small === 0, 'rider: vehicle cards are at least 44px tall');
  // route above sheet
  const sheetTop = await rider.evaluate(() => document.querySelector('.vehicle-sheet').getBoundingClientRect().top);
  ok(sheetTop >= 0, 'rider: vehicle sheet top inside the viewport');
  await rider.waitForFunction(() => { const b = document.querySelector('[data-testid=vehicle-continue]'); return b && !b.disabled; });
  await rider.click('[data-vehicle=COMFORT]');
  await rider.click('[data-testid=vehicle-continue]');
  await rider.waitForFunction(() => document.querySelectorAll('.tier-price strong').length === 1);
  ok(/Comfort/.test(await rider.textContent('[data-testid=chosen-vehicle]')), 'rider: fare screen shows only the chosen vehicle (Comfort)');
  await shot(rider, 'v06-rider-fare-comfort');
  await rider.click('.sheet .cta');
  await rider.waitForSelector('[data-testid=request-error]');
  ok(true, 'rider: no Comfort driver online, request refused and the reason is shown: ' + (await rider.textContent('[data-testid=request-error]')).trim());
  await shot(rider, 'v07-rider-no-driver');
  ok(await driver.locator('.request-card').count() === 0, 'driver (motorbike): not offered a Comfort ride');
  // change to moto
  await rider.click('[data-testid=change-vehicle]');
  await rider.waitForSelector('[data-testid=vehicle-sheet]');
  ok(await rider.locator('[data-vehicle=COMFORT][aria-checked=true]').count() === 1, 'rider: changing vehicle keeps the previous choice highlighted');
  await rider.click('[data-vehicle=MOTO]'); await rider.click('[data-testid=vehicle-continue]');
  await rider.waitForFunction(() => document.querySelectorAll('.tier-price strong').length === 1);
  ok(/Motorbike/.test(await rider.textContent('[data-testid=chosen-vehicle]')), 'rider: fare screen now shows Motorbike');
  await rider.click('.sheet .cta');
  await driver.waitForSelector('.request-card', { timeout: 30000 });
  const rc2 = await driver.textContent('.request-card');
  ok(/MOTO/i.test(rc2), 'driver (motorbike): gets the MOTO request: ' + rc2.replace(/\s+/g, ' ').trim().slice(0, 60));
  await shot(driver, 'v08-driver-gets-moto');

  // ---------- ARABIC ----------
  for (const [pg, tag] of [[rider, 'rider'], [driver, 'driver']]) { await pg.click('button[aria-label=language]'); await pg.waitForTimeout(500); }
  const ra = await rider.evaluate(() => document.body.innerText); const da = await driver.evaluate(() => document.body.innerText);
  ok(LATIN(da).length === 0, 'driver (Arabic, request screen): no English left ' + LATIN(da).join(','));
  await driver.screenshot({ path: SHOTS + '/v09-driver-ar.png' });
  // fresh rider in Arabic to see the vehicle step
  const rc3 = await mk(390, 844); const r2 = await rc3.newPage(); r2.setDefaultTimeout(15000); watch(r2, 'rider2');
  await signup(r2, 'RIDER', 4); await r2.click('button[aria-label=language]'); await r2.waitForTimeout(500);
  await riderToVehicleStep(r2); await r2.waitForTimeout(800);
  const t2 = await r2.evaluate(() => document.querySelector('.vehicle-sheet').innerText);
  ok(LATIN(t2).length === 0, 'rider vehicle step (Arabic): no English left ' + LATIN(t2).join(',') + ' | ' + t2.replace(/\s+/g, ' ').slice(0, 80));
  ok(await r2.evaluate(() => document.documentElement.dir === 'rtl'), 'rider: RTL on the vehicle step');
  await shot(r2, 'v10-rider-vehicle-ar');
  ok(await r2.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'rider vehicle step (Arabic): no horizontal scroll');
  // driver setup in Arabic
  const dc4 = await mk(390, 844); const d2 = await dc4.newPage(); d2.setDefaultTimeout(12000); watch(d2, 'driver2');
  await signup(d2, 'DRIVER', 4); await d2.click('button[aria-label=language]'); await d2.waitForSelector('#lic');
  const t3 = await d2.evaluate(() => document.querySelector('.setup-sheet').innerText);
  ok(LATIN(t3).length === 0, 'driver setup (Arabic): no English left ' + LATIN(t3).join(',') + ' | ' + t3.replace(/\s+/g, ' ').slice(0, 80));
  await shot(d2, 'v11-driver-setup-ar');
  ok(await d2.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'driver setup (Arabic): no horizontal scroll');

  // ---------- SIZES ----------
  for (const [w, h] of [[360, 640], [768, 1024], [1440, 800]]) {
    for (const [pg, sel, tag] of [[r2, '[data-testid=vehicle-continue]', 'rider vehicle step'], [d2, '.setup-sheet button.cta', 'driver setup']]) {
      await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(600);
      if (tag === 'rider vehicle step') { await pg.goto(`${BASE}/`, { waitUntil: 'networkidle' }); await riderToVehicleStep(pg); await pg.waitForTimeout(500); }
      const hs = await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
      ok(hs, `${tag} ${w}x${h}: no horizontal scroll`);
      const reach = await pg.evaluate((s) => { const e = document.querySelector(s); if (!e) return 'missing'; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && (!nav || r.bottom <= nav.top + 1) ? 'ok' : 'hidden ' + JSON.stringify([r.top, r.bottom, nav?.top, innerHeight]); }, sel);
      ok(reach === 'ok', `${tag} ${w}x${h}: main button reachable (${reach})`);
      await shot(pg, `v12-${tag.replace(/ /g, '-')}-${w}x${h}`);
    }
  }
} catch (e) { ok(false, 'ABORT ' + e.message.split('\n')[0]); for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/ABORT-${Math.random().toString(36).slice(2, 5)}.png` }).catch(() => {}); }
await b.close();
console.log(`\nSUMMARY ${passed} passed, ${problems.length} failed`); problems.forEach((x) => console.log(' - ' + x));
process.exit(problems.length ? 1 : 0);
