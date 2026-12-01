import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
const BASE = 'http://localhost:8090';
const SHOTS = process.env.SHOTS ?? '/tmp/shots';
mkdirSync(SHOTS, { recursive: true });
const TS = Date.now();
const LIAR = { latitude: 30.0507, longitude: 31.2489, accuracy: 1 };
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

try {
  // ---------- RIDER ----------
  const rc = await mk(); const rider = await rc.newPage(); watch(rider, 'rider');
  const ru = await signup(rider, 'RIDER', 1);
  await rider.waitForSelector('[data-testid=rider-locate]');
  await rider.waitForTimeout(2500);
  const cov = await mapCoversViewport(rider);
  ok(cov.n > 6 && cov.cover > 0.95 && cov.coverY > 0.95, `rider map tiles cover the screen (${cov.n} tiles, x ${cov.cover.toFixed(2)}, y ${cov.coverY.toFixed(2)})`);
  await shot(rider, 'r01-pickup-stage');
  ok(await rider.locator('#pickup-search').count() === 1, 'rider: pickup search box present on first screen');
  // lying browser location must NOT be used without confirmation
  await rider.click('[data-testid=rider-locate]');
  await rider.waitForSelector('[data-testid=loc-yes]', { timeout: 15000 });
  const place = await rider.textContent('[data-testid=loc-place]');
  const diag = await rider.textContent('[data-testid=loc-diag]');
  ok(/Browser location/.test(diag), 'rider: confirm card shows raw browser fix: ' + diag.trim());
  console.log('   place label:', place.trim());
  ok(await rider.locator('.hint-card >> text=Pickup').count() === 1, 'rider: still on Pickup step until user confirms');
  await rider.waitForTimeout(1200);
  await shot(rider, 'r02-confirm-card');
  await rider.click('[data-testid=loc-no]');
  await rider.waitForTimeout(400);
  ok(await rider.evaluate(() => document.activeElement?.id === 'pickup-search'), 'rider: "No" focuses the pickup search box');
  // search for the real place with type-ahead
  await rider.keyboard.type('shibin el qanater', { delay: 40 });
  await rider.waitForSelector('[data-testid=place-suggestions] .search-result', { timeout: 15000 });
  const n1 = await rider.locator('.search-result').count();
  ok(n1 > 0, `rider: suggestions appear while typing (${n1})`);
  await shot(rider, 'r03-pickup-suggestions');
  await rider.keyboard.press('ArrowDown'); await rider.keyboard.press('Enter');
  await rider.waitForSelector('.hint-card >> text=Dropoff', { timeout: 8000 });
  ok(true, 'rider: picking a suggestion sets the pickup and moves on to Dropoff');
  await rider.waitForTimeout(1500);
  const pk = await rider.textContent('[data-testid=pickup-label]').catch(() => '');
  ok(!!pk, 'rider: pickup name shown: ' + pk.trim());
  const saved = await rider.evaluate(() => localStorage.getItem('ryde.manualLocation'));
  ok(saved && JSON.parse(saved).lat > 30.2, 'rider: chosen place remembered (' + saved + ')');
  await shot(rider, 'r04-pickup-set');
  // destination
  await rider.click('#destination-search'); await rider.keyboard.type('tahrir', { delay: 40 });
  await rider.waitForSelector('[data-testid=place-suggestions] .search-result', { timeout: 15000 });
  await shot(rider, 'r05-dest-suggestions');
  await rider.locator('.search-result').first().click();
  await rider.waitForSelector('[data-testid=dest-confirm]', { timeout: 5000 });
  await rider.waitForTimeout(1500);
  const markers = await rider.locator('.leaflet-marker-icon').count();
  ok(markers >= 2, `rider: map jumped to the place with a marker (${markers} markers)`);
  await shot(rider, 'r06-dest-marker-confirm');
  await rider.click('[data-testid=dest-confirm-btn]');
  await riderPickVehicle(rider);
  await shot(rider, 'r07-estimate');
  ok(true, 'rider: confirm destination opens fare options');
  // ---------- DRIVER ----------
  const dc = await mk(); const driver = await dc.newPage(); watch(driver, 'driver');
  await signup(driver, 'DRIVER', 1);
  await driverSetup(driver, 'STANDARD', 'u' + TS);
  await driver.waitForSelector('button:has-text("Go online")');
  await driver.waitForTimeout(2500);
  await shot(driver, 'd01-offline-no-location');
  const cd = await mapCoversViewport(driver);
  ok(cd.n > 6 && cd.cover > 0.95 && cd.coverY > 0.95, `driver map tiles cover the screen (${cd.n} tiles, x ${cd.cover.toFixed(2)}, y ${cd.coverY.toFixed(2)})`);
  ok(await driver.locator('.leaflet-marker-icon').count() === 0, 'driver: no car pin at a made-up spot before a location is set');
  await driver.click('button:has-text("Go online")');
  await driver.waitForTimeout(400);
  ok(await driver.locator('[data-testid=driver-need-location]').count() === 1, 'driver: Go online without a location asks to set it first');
  await shot(driver, 'd02-need-location');
  await driver.click('[data-testid=driver-locate]');
  await driver.waitForSelector('[data-testid=loc-yes]', { timeout: 15000 });
  await driver.waitForTimeout(1200);
  await shot(driver, 'd03-confirm');
  await driver.click('[data-testid=loc-no]');
  await driver.waitForTimeout(400);
  await driver.keyboard.type('banha', { delay: 40 });
  await driver.waitForSelector('[data-testid=place-suggestions] .search-result');
  await shot(driver, 'd04-suggestions');
  await driver.locator('.search-result').first().click();
  await driver.waitForTimeout(1200);
  ok(await driver.locator('.leaflet-marker-icon').count() >= 1, 'driver: car pin appears at the searched place');
  const lbl = await driver.textContent('[data-testid=driver-loc-label]');
  ok(!/not set/i.test(lbl), 'driver: location label shown: ' + lbl.trim());
  await shot(driver, 'd05-location-set');
  await driver.click('button:has-text("Go online")');
  await driver.waitForSelector('.pill');
  await shot(driver, 'd06-online');
  // map tap sets location too
  const mb = await driver.locator('.map-host').boundingBox();
  await driver.mouse.click(mb.x + mb.width * 0.3, mb.y + mb.height * 0.7);
  await driver.waitForTimeout(1500);
  ok(await driver.locator('[data-testid=loc-card][data-state=saved]').count() === 1, 'driver: tapping the map sets the location');
  await shot(driver, 'd07-tap-set');
  // ---------- RIDE ----------
  await rider.click('.sheet .cta');
  await driver.waitForSelector('.request-card', { timeout: 40000 });
  await shot(driver, 'd08-request');
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")');
  await rider.waitForTimeout(4000); await shot(rider, 'r08-accepted');
  await driver.click('button:has-text("Start trip")');
  await driver.waitForSelector('button:has-text("Complete trip")'); await shot(driver, 'd09-inprogress');
  await driver.click('button:has-text("Complete trip")');
  await driver.waitForSelector('text=Trip completed'); await shot(driver, 'd10-completed');
  await rider.waitForSelector('button:has-text("Pay (test mode)")', { timeout: 20000 }); await shot(rider, 'r09-pay');
  const payBtn = 'button:has-text("Pay (test mode)")';
  await rider.route('**/api/payments/*/charge', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Stripe PaymentIntent creation failed: No such API key' }) }));
  await rider.click(payBtn); await rider.waitForSelector('.pay-error', { timeout: 5000 }); await shot(rider, 'r09b-pay-error');
  ok((await rider.textContent('.pay-error')).includes('Stripe PaymentIntent creation failed') && await rider.locator(payBtn).isEnabled(), 'rider: a failed charge shows the server message and Pay is usable again');
  await rider.unroute('**/api/payments/*/charge');
  await rider.route('**/api/payments/*/charge', (r) => r.abort());
  await rider.click(payBtn); await rider.waitForFunction(() => !document.querySelector('button.cta')?.textContent?.includes('Loading'), null, { timeout: 5000 });
  ok((await rider.textContent('.pay-error')).trim().length > 5, 'rider: unreachable backend shows a network error: ' + (await rider.textContent('.pay-error')).trim());
  await rider.unroute('**/api/payments/*/charge');
  await rider.route('**/api/payments/*/charge', () => {});
  await rider.clock.install();
  await rider.click(payBtn); await rider.waitForTimeout(300);
  ok((await rider.textContent('button.cta')).includes('Loading'), 'rider: Pay shows Loading while waiting');
  await rider.clock.runFor(26000); await rider.waitForTimeout(300); await shot(rider, 'r09c-pay-timeout');
  ok((await rider.textContent('.pay-error')).includes('did not answer in time') && await rider.locator(payBtn).isEnabled(), 'rider: a hanging charge ends in a timeout message after 25 s');
  await rider.unroute('**/api/payments/*/charge');
  await rider.click(payBtn); await rider.waitForTimeout(1500); await shot(rider, 'r10-paid');
  ok(await rider.locator('.pay-error').count() === 0, 'rider: error clears and payment succeeds');
  ok(await rider.locator('.paid-ok').count() >= 1, 'rider: payment completes and a receipt shows');
  await rider.locator('.star').nth(4).click(); await rider.click('.rate-submit'); await rider.waitForTimeout(500);
  ok(await rider.locator('[data-testid=rated]').count() === 1, 'rider: rating submitted');
  await driver.locator('.star').nth(3).click(); await driver.click('button:has-text("Submit")').catch(() => {}); 
  await driver.click('button:has-text("Back online")'); await driver.waitForSelector('.pill');
  // ---------- ARABIC + LIGHT ----------
  for (const [pg, tag] of [[rider, 'rider'], [driver, 'driver']]) {
    await pg.click('[data-testid=lang-toggle]'); await pg.waitForTimeout(400);
    ok(await pg.evaluate(() => document.documentElement.dir === 'rtl'), `${tag}: Arabic switches to RTL`);
    await pg.click('[data-testid=theme-toggle]'); await pg.waitForTimeout(800);
  }
  await driver.waitForTimeout(1500); await shot(driver, 'd11-ar-light-online');
  await driver.reload({ waitUntil: 'networkidle' }); await driver.waitForTimeout(2500); await shot(driver, 'd12-ar-light-reload');
  await rider.reload({ waitUntil: 'networkidle' }); await rider.waitForSelector('[data-testid=rider-locate]'); await rider.waitForTimeout(2000);
  await rider.click('[data-testid=rider-locate]'); await rider.waitForTimeout(1200); await shot(rider, 'r11-ar-light-saved');
  ok(await rider.locator('[data-testid=loc-card][data-state=saved], .hint-card >> text=/Dropoff|الوجهة/').count() >= 1, 'rider: locate button uses the saved location (no browser guess)');
  // search while backend is down -> direct fallback
  await rider.evaluate(() => fetch('http://localhost:8888/__fail-search?on=1'));
  await rider.fill('#destination-search', 'مول'); await rider.waitForTimeout(3500); await shot(rider, 'r12-ar-search-fallback');
  ok(await rider.locator('.search-result').count() > 0, 'rider: suggestions still appear if the backend search is down (browser fallback)');
  await rider.evaluate(() => fetch('http://localhost:8888/__fail-search?on=0'));
  // ---------- SCREEN SIZES ----------
  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1920, 1080]]) {
    for (const [pg, tag] of [[rider, 'rider'], [driver, 'driver']]) {
      await pg.setViewportSize({ width: w, height: h }); await pg.goto(`${BASE}/`, { waitUntil: 'networkidle' }); await pg.waitForTimeout(2200);
      const sw = await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
      ok(sw, `${tag} ${w}x${h}: no horizontal scroll`);
      const cv = await mapCoversViewport(pg); ok(cv.n > 4 && cv.cover > 0.95 && cv.coverY > 0.95, `${tag} ${w}x${h}: map fully tiled (${cv.n})`);
      await shot(pg, `m-${tag}-${w}x${h}`);
    }
  }
} catch (e) { ok(false, 'ABORT ' + e.message.split('\n')[0]); for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/ABORT-${Math.random().toString(36).slice(2, 5)}.png` }).catch(() => {}); }
await b.close();
console.log(`\nSUMMARY ${passed} passed, ${problems.length} failed`); problems.forEach((x) => console.log(' - ' + x));
