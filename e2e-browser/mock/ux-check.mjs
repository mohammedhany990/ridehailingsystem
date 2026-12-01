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


const GOOD = { latitude: 30.19, longitude: 31.31, accuracy: 25 };
try {
  const rc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: GOOD, permissions: ['geolocation'] });
  const rider = await rc.newPage(); watch(rider, 'rider');
  await signup(rider, 'RIDER', 11);
  await rider.waitForSelector('[data-testid=rider-locate]');
  await rider.click('[data-testid=rider-locate]'); await rider.waitForSelector('[data-testid=loc-yes]'); await rider.click('[data-testid=loc-yes]');
  await rider.waitForSelector('[data-testid=change-pickup]', { timeout: 10000 });
  ok(true, 'rider: after the pickup is set a visible "Change pickup" button is on the card: ' + (await rider.textContent('[data-testid=change-pickup]')).trim());
  await shot(rider, 'ux-rider-dropoff-light');
  await rider.click('[data-testid=change-pickup]'); await rider.waitForTimeout(500);
  ok(await rider.locator('#pickup-search').count() === 1, 'rider: Change pickup returns to the pickup step with search');
  const mb = await rider.locator('.map-host').boundingBox();
  await rider.mouse.click(mb.x + mb.width * 0.3, mb.y + mb.height * 0.7); await rider.waitForTimeout(1500);
  ok(await rider.locator('[data-testid=change-pickup]').count() === 1 && await rider.locator('#destination-search').count() === 1, 'rider: tapping the map sets the new pickup and moves on');
  await rider.evaluate(() => { localStorage.setItem('rh.theme', 'dark'); document.documentElement.setAttribute('data-theme', 'dark'); });
  await rider.reload({ waitUntil: 'networkidle' }); await rider.waitForTimeout(4000);
  await shot(rider, 'ux-rider-dark');
  const dc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: GOOD, permissions: ['geolocation'] });
  const driver = await dc.newPage(); watch(driver, 'driver');
  await signup(driver, 'DRIVER', 11);
  await driverSetup(driver, 'STANDARD', 'x' + TS);
  await driver.waitForSelector('button:has-text("Go online")');
  await driver.click('[data-testid=driver-locate]'); await driver.waitForSelector('[data-testid=loc-yes]'); await driver.click('[data-testid=loc-yes]'); await driver.waitForTimeout(800);
  ok(await driver.locator('[data-testid=driver-change]').isVisible(), 'driver: a visible Change control sits on the location bar: ' + (await driver.textContent('[data-testid=driver-change]')).trim());
  await driver.route('**/api/drivers/**', (r) => r.abort());
  await driver.route('**/api/**/online', (r) => r.abort());
  await driver.click('button:has-text("Go online")'); await driver.waitForSelector('[data-testid=driver-error]', { timeout: 5000 });
  const box = await driver.locator('[data-testid=driver-error]').boundingBox();
  const panel = await driver.locator('[data-testid=driver-loc-bar]').boundingBox();
  ok(box.y > panel.y + panel.height - 1 || box.y + box.height < panel.y, 'driver: error is not covered by the location panel: ' + (await driver.textContent('[data-testid=driver-error]')).trim());
  await shot(driver, 'ux-driver-error');
} catch (e) { ok(false, 'ABORT ' + e.message.split('\n')[0]); }
console.log('SUMMARY', passed, 'passed,', problems.length, 'failed'); problems.forEach((x) => console.log(' -', x));
await b.close();
