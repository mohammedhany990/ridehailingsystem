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


const GOOD = { latitude: 30.19, longitude: 31.31, accuracy: 25 };
const paths = (p) => p.locator('.leaflet-overlay-pane path').count();
try {
  const rc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: GOOD, permissions: ['geolocation'] });
  const rider = await rc.newPage(); watch(rider, 'rider');
  await signup(rider, 'RIDER', 41);
  const dc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 30.21, longitude: 31.33, accuracy: 25 }, permissions: ['geolocation'] });
  const driver = await dc.newPage(); watch(driver, 'driver');
  await signup(driver, 'DRIVER', 41);
  await driverSetup(driver, 'STANDARD', 'z' + TS);
  await driver.waitForSelector('button:has-text("Go online")');
  await driver.click('[data-testid=driver-locate]'); await driver.waitForSelector('[data-testid=loc-yes]'); await driver.click('[data-testid=loc-yes]'); await driver.waitForTimeout(800);
  await driver.click('button:has-text("Go online")'); await driver.waitForSelector('.pill');
  await rider.waitForSelector('[data-testid=rider-locate]');
  await rider.click('[data-testid=rider-locate]'); await rider.waitForSelector('[data-testid=loc-yes]'); await rider.click('[data-testid=loc-yes]');
  await rider.waitForSelector('#destination-search');
  await rider.click('#destination-search'); await rider.keyboard.type('tahrir', { delay: 40 });
  await rider.waitForSelector('[data-testid=place-suggestions] .search-result', { timeout: 15000 });
  await rider.locator('.search-result').first().click();
  await rider.waitForSelector('[data-testid=dest-confirm]'); await rider.click('[data-testid=dest-confirm-btn]');
  await riderPickVehicle(rider);
  await rider.click('.sheet .cta');
  await rider.waitForSelector('button.ghost.danger', { timeout: 15000 });
  await rider.reload({ waitUntil: 'networkidle' });
  await rider.waitForTimeout(2500);
  ok(await rider.locator('#destination-search').count() === 0, 'rider: reload while searching keeps the ride (no new-trip form)');
  await shot(rider, 'rider-resume-searching');
  await driver.waitForSelector('.request-card', { timeout: 40000 }); await driver.waitForTimeout(1500);
  ok(await paths(driver) >= 1, 'driver: incoming request shows the pickup to dropoff route (' + await paths(driver) + ' lines)');
  await shot(driver, 'dr-request');
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")');
  await rider.waitForSelector('button.ghost.danger', { timeout: 20000 });
  await rider.reload({ waitUntil: 'networkidle' });
  await rider.waitForSelector('button.ghost.danger', { timeout: 20000 });
  ok(await rider.locator('#destination-search').count() === 0, 'rider: reload after accept resumes the active ride, not a new-trip form');
  ok(await paths(rider) >= 1, 'rider: route line is drawn again after reload (' + await paths(rider) + ')');
  await shot(rider, 'rider-resume-active');
  await rider.locator('button.ghost.danger').first().click();
  await driver.waitForSelector('[data-testid=driver-notice]', { timeout: 25000 });
  ok(await rider.locator('#destination-search, [data-testid=rider-locate]').count() >= 1, 'rider: cancel after resume returns to a fresh trip screen');
} catch (e) { ok(false, 'ABORT ' + e.message.split('\n')[0]); }
console.log('SUMMARY', passed, 'passed,', problems.length, 'failed'); problems.forEach((x) => console.log(' -', x));
await b.close();
