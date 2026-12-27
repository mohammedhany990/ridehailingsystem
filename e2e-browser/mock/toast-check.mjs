import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
const BASE = 'http://localhost:8090';
const SHOTS = process.env.SHOTS ?? '/tmp/shots';
mkdirSync(SHOTS, { recursive: true });
const TS = Date.now();
const problems = []; let passed = 0;
const ok = (c, m) => { if (c) { passed++; console.log('PASS', m); } else { problems.push(m); console.log('FAIL', m); } return c; };
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const watch = (p, l) => { p.on('pageerror', (e) => ok(false, `${l}: page error ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/tile|ERR_|Failed to load resource|stomp|ws|sockjs|Permissions policy/i.test(m.text())) console.log('CONSOLE', l, m.text().slice(0, 160)); }); };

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
async function requestRide(rider) {
  await rider.goto(`${BASE}/?loc=30.19,31.31`, { waitUntil: 'networkidle' });
  await rider.waitForSelector('#destination-search', { timeout: 20000 });
  await rider.click('#destination-search');
  await rider.keyboard.type('tahrir', { delay: 40 });
  await rider.waitForSelector('[data-testid=place-suggestions] .search-result', { timeout: 20000 });
  await rider.locator('.search-result').first().click();
  await rider.waitForSelector('[data-testid=dest-confirm]');
  await rider.click('[data-testid=dest-confirm-btn]');
  await riderPickVehicle(rider);
  await rider.click('.sheet .cta');
}
async function driverOnline(driver, first = false) {
  await driver.goto(`${BASE}/?loc=30.21,31.33`, { waitUntil: 'networkidle' });
  await driver.waitForSelector('.pill, .sheet .cta', { timeout: 25000 });
  if ((await driver.locator('.pill').count()) === 0) await driver.click('.sheet .cta');
  await driver.waitForSelector('.pill', { timeout: 25000 });
  if (first) await driver.waitForTimeout(500);
}
async function cycle(rider, driver, cancelBy) {
  await requestRide(rider);
  await driver.waitForSelector('.request-card', { timeout: 40000 });
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")', { timeout: 30000 });
  if (cancelBy === 'rider') {
    await rider.waitForSelector('button.ghost.danger');
    await rider.locator('button.ghost.danger').first().click();
  } else {
    await driver.click('[data-testid=cancel-ride]');
    await driver.click('[data-testid=cancel-ride-yes]');
  }
  await driver.waitForSelector('[data-testid=driver-notice]', { timeout: 30000 });
}
async function gone(p, id) {
  await p.waitForFunction((x) => document.querySelectorAll(`[data-testid="${x}"]`).length === 0, id, { timeout: 8000 });
}

let rider, driver;
try {
  const rc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 30.19, longitude: 31.31, accuracy: 25 }, permissions: ['geolocation'] });
  rider = await rc.newPage(); watch(rider, 'rider');
  await signup(rider, 'RIDER', 41);
  const dc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 30.21, longitude: 31.33, accuracy: 25 }, permissions: ['geolocation'] });
  driver = await dc.newPage(); watch(driver, 'driver');
  await signup(driver, 'DRIVER', 41);
  await driverSetup(driver, 'STANDARD', 'z' + TS);
  await driverOnline(driver, true);

  await cycle(rider, driver, 'rider');
  ok((await driver.locator('[data-testid=driver-notice]').innerText()).includes('rider cancelled'), 'toast: the rider-cancelled notice shows as a toast');
  ok(await driver.locator('[data-testid=driver-notice-close]').count() === 1, 'toast: the notice toast has a close X');
  await driver.waitForTimeout(400);
  await shot(driver, 'toast-01-rider-cancelled');
  await driver.click('[data-testid=driver-notice-close]');
  await gone(driver, 'driver-notice');
  ok(true, 'toast: clicking the X dismisses the toast');
  await driver.waitForTimeout(3000);
  ok(await driver.locator('[data-testid=driver-notice]').count() === 0, 'toast: the dismissed toast does not come back');
  ok(await driver.locator('.toast').count() === 0, 'toast: no stale toast element is left behind');

  await cycle(rider, driver, 'driver');
  ok((await driver.locator('[data-testid=driver-notice]').innerText()).includes('You cancelled'), 'toast: the driver-cancelled notice shows as a toast');
  ok(await driver.locator('[data-testid=driver-notice-close]').evaluate((el) => el.tabIndex >= 0 && !el.disabled), 'toast: the close X is a focusable button');
  let focused = false;
  await driver.locator('[data-testid=theme-toggle]').focus();
  for (let i = 0; i < 60 && !focused; i++) {
    await driver.keyboard.press('Tab');
    focused = await driver.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'driver-notice-close');
  }
  ok(focused, 'toast: Tab reaches the close X');
  await driver.waitForTimeout(300);
  await shot(driver, 'toast-02-keyboard-focus');
  await driver.keyboard.press('Enter');
  await gone(driver, 'driver-notice');
  ok(true, 'toast: Enter on the focused X dismisses the toast');

  await driver.evaluate(() => { localStorage.setItem('rh.theme', 'light'); localStorage.setItem('rh.lang', 'ar'); });
  await driverOnline(driver);
  const pushed = await driver.evaluate(async () => {
    const token = localStorage.getItem('rh.access_token');
    const res = await fetch('http://localhost:8888/__notify', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ type: 'RIDE_ACCEPTED', audience: 'DRIVER' }) });
    return res.ok;
  });
  ok(pushed, 'toast: a pushed notification reaches the mock');
  await driver.waitForSelector('[data-testid=toast]', { timeout: 25000 });
  ok((await driver.locator('[data-testid=toast-close]').getAttribute('aria-label')) === 'إغلاق الإشعار', 'toast: a notification toast carries the same X, labelled in Arabic');
  await driver.waitForTimeout(400);
  await shot(driver, 'toast-03-notification-arabic-light');
  await driver.evaluate(() => { window.__behind = 0; document.addEventListener('click', (e) => { const t = e.target; if (!(t instanceof Element) || !t.closest('.toast')) window.__behind++; }, true); });
  const box = await driver.locator('[data-testid=toast]').boundingBox();
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  await driver.mouse.move(x, y);
  await driver.mouse.down();
  for (let i = 1; i <= 8; i++) await driver.mouse.move(x - i * (box.width / 8), y, { steps: 2 });
  await driver.mouse.up();
  await gone(driver, 'toast');
  ok(true, 'toast: swiping the toast dismisses it (RTL, light theme, mouse)');
  ok(await driver.evaluate(() => window.__behind) === 0, 'toast: the swipe does not click the app behind the toast');
  await shot(driver, 'toast-04-swiped-away');
  await driver.waitForTimeout(16500);
  ok(await driver.locator('[data-testid=toast]').count() === 0, 'toast: the swiped toast does not come back on the next sync');
} catch (e) {
  ok(false, 'ABORT ' + e.message.split('\n')[0]);
  for (const [n, pg] of [['rider', rider], ['driver', driver]]) {
    if (!pg) continue;
    console.log('STATE', n, pg.url());
    await pg.screenshot({ path: `${SHOTS}/abort-${n}.png` }).catch(() => {});
    console.log('TEXT', n, (await pg.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300));
  }
}
console.log('SUMMARY', passed, 'passed,', problems.length, 'failed'); problems.forEach((x) => console.log(' -', x));
await b.close();
process.exit(problems.length ? 1 : 0);
