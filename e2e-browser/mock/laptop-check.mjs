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


const COARSE = { latitude: 30.0746, longitude: 31.2047, accuracy: 1745 };
const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('ryde.manualLocation') || 'null'));
const near = (a, lat, lng, tol = 0.01) => a && Math.abs(a.lat - lat) < tol && Math.abs(a.lng - lng) < tol;
const centerOf = async (p, sel) => { const bb = await p.locator(sel).first().boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }; };
try {
  const rc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: COARSE, permissions: ['geolocation'] });
  const rider = await rc.newPage(); watch(rider, 'rider');
  await signup(rider, 'RIDER', 7);
  await rider.waitForSelector('[data-testid=rider-locate]');
  await rider.click('[data-testid=rider-locate]');
  await rider.waitForSelector('[data-testid=loc-no].yes', { timeout: 15000 });
  ok(true, 'rider: coarse laptop fix makes "choose on map" the primary action');
  await rider.click('[data-testid=loc-no]'); await rider.waitForTimeout(400);
  const mb = await rider.locator('.map-host').boundingBox();
  await rider.mouse.click(mb.x + mb.width * 0.5, mb.y + mb.height * 0.6); await rider.waitForTimeout(1500);
  const s1 = await saved(rider);
  ok(s1 && !near(s1, 30.0746, 31.2047, 0.0005), 'rider: tapping the map sets the pickup and saves it (' + JSON.stringify(s1) + ')');
  ok(await rider.locator('.leaflet-marker-draggable').count() >= 1, 'rider: pickup pin is draggable');
  const pin = await centerOf(rider, '.leaflet-marker-draggable');
  await rider.mouse.move(pin.x, pin.y); await rider.mouse.down(); await rider.mouse.move(pin.x + 40, pin.y + 40, { steps: 8 }); await rider.mouse.up(); await rider.waitForTimeout(1200);
  const s2 = await saved(rider);
  ok(s2 && (s2.lat !== s1.lat || s2.lng !== s1.lng), 'rider: dragging the pin moves and saves the pickup');
  await rider.reload({ waitUntil: 'networkidle' }); await rider.waitForSelector('[data-testid=rider-locate]');
  await rider.click('[data-testid=rider-locate]'); await rider.waitForTimeout(1500);
  ok(await rider.locator('[data-testid=loc-yes]').count() === 0 && near(await saved(rider), s2.lat, s2.lng, 1e-6), 'rider: after reload the locate button uses the remembered point, no browser guess');
  await shot(rider, 'laptop-rider');
  const o = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: COARSE, permissions: ['geolocation'] });
  const op = await o.newPage(); watch(op, 'override');
  await op.goto(`${BASE}/login?loc=30.19,31.31`, { waitUntil: 'networkidle' }); await op.waitForTimeout(800);
  ok(near(await saved(op), 30.19, 31.31, 1e-6), 'override: ?loc=lat,lng sets the saved location');

  const dc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: COARSE, permissions: ['geolocation'] });
  const driver = await dc.newPage(); watch(driver, 'driver');
  await signup(driver, 'DRIVER', 7);
  await driverSetup(driver, 'STANDARD', 'l' + TS);
  await driver.waitForSelector('button:has-text("Go online")');
  await driver.click('[data-testid=driver-locate]');
  await driver.waitForSelector('[data-testid=loc-no].yes', { timeout: 15000 });
  await driver.click('[data-testid=loc-no]'); await driver.waitForTimeout(400);
  const dm = await driver.locator('.map-host').boundingBox();
  await driver.mouse.click(dm.x + dm.width * 0.4, dm.y + dm.height * 0.5); await driver.waitForTimeout(1500);
  const d1 = await saved(driver);
  ok(d1 && !near(d1, 30.0746, 31.2047, 0.0005), 'driver: tapping the map sets the car position and saves it');
  ok(await driver.locator('.leaflet-marker-draggable').count() >= 1, 'driver: car pin is draggable');
  const car = await centerOf(driver, '.leaflet-marker-draggable');
  await driver.mouse.move(car.x, car.y); await driver.mouse.down(); await driver.mouse.move(car.x + 50, car.y - 30, { steps: 8 }); await driver.mouse.up(); await driver.waitForTimeout(1200);
  const d2 = await saved(driver);
  ok(d2 && (d2.lat !== d1.lat || d2.lng !== d1.lng), 'driver: dragging the car pin moves and saves the position');
  await driver.click('[data-testid=driver-locate]'); await driver.waitForTimeout(800);
  ok(await driver.locator('[data-testid=loc-change]').isVisible(), 'driver: locate button with a remembered point shows it with Change / Detect again, not a silent reuse');
  await driver.click('button:has-text("Go online")'); await driver.waitForSelector('.pill');
  ok(true, 'driver: goes online from the dragged position');
  await shot(driver, 'laptop-driver');
} catch (e) { ok(false, 'ABORT ' + e.message.split('\n')[0]); }
console.log('\nSUMMARY', passed, 'passed,', problems.length, 'failed'); problems.forEach((x) => console.log(' -', x));
await b.close();
