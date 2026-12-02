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


const GOOD = { latitude: 30.2537845, longitude: 31.2932064, accuracy: 25 };
const paths = (p) => p.locator('.leaflet-overlay-pane path').count();
await fetch('http://localhost:8888/__alts?on=1');
try {
  const rc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: GOOD, permissions: ['geolocation'] });
  const rider = await rc.newPage(); watch(rider, 'rider');
  await signup(rider, 'RIDER', 31);
  const dc = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 30.255, longitude: 31.294, accuracy: 25 }, permissions: ['geolocation'] });
  const driver = await dc.newPage(); watch(driver, 'driver');
  await signup(driver, 'DRIVER', 31);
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
  const chips = rider.locator('[data-testid=route-chip]');
  ok(await chips.count() >= 2, 'rider sees 2 route chips when the server returns 2 routes (' + await chips.count() + ')');
  const faint = () => rider.locator('.leaflet-overlay-pane path').evaluateAll((ps) => ps.map((p) => p.getAttribute('stroke-opacity')));
  const ops = await faint();
  ok(ops.length >= 2 && ops.some((o) => Number(o) < 0.5) && ops.some((o) => Number(o) > 0.8), 'selected route solid and the other lighter ' + JSON.stringify(ops));
  const priceBefore = await rider.locator('.tier-price strong').first().innerText();
  const kmBefore = await rider.locator('.route-summary').innerText();
  await chips.nth(1).click(); await rider.waitForTimeout(1500);
  const priceAfter = await rider.locator('.tier-price strong').first().innerText();
  const kmAfter = await rider.locator('.route-summary').innerText();
  ok(kmBefore !== kmAfter, 'summary distance follows the chosen route (' + kmBefore.replace(/\n/g, ' ') + ' -> ' + kmAfter.replace(/\n/g, ' ') + ')');
  ok(priceBefore !== priceAfter, 'fare estimate follows the chosen route (' + priceBefore + ' -> ' + priceAfter + ')');
  ok(await chips.nth(1).getAttribute('aria-checked') === 'true', 'second chip selected');
  const solidVerts = await rider.locator('.leaflet-overlay-pane path').evaluateAll((ps) => ps.filter((p) => Number(p.getAttribute('stroke-opacity')) > 0.8).map((p) => (p.getAttribute('d') || '').split('L').length));
  console.log('rider chips', await chips.allInnerTexts());
  await shot(rider, 'kafr-taha-rider-routes');
  await rider.click('.sheet .cta');
  await driver.waitForSelector('.request-card', { timeout: 40000 });
  await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")'); await driver.waitForTimeout(2500);
  const calls = await (await fetch('http://localhost:8888/__routecalls')).json();
  ok(calls.some((c) => c.idx === 1), 'driver route request carries the rider choice routeIndex=1 (' + JSON.stringify(calls.slice(-3)) + ')');
  const dp = await driver.locator('.leaflet-overlay-pane path').evaluateAll((ps) => ps.map((p) => (p.getAttribute('d') || '').split('L').length));
  const riderAll = calls.find((c) => c.all && c.all.length > 1 && c.all[0].endsWith(',30.2694'))?.all;
  const driverSig = calls.filter((c) => c.idx === 1 && c.sig && c.sig.endsWith(',30.2694')).map((c) => c.sig).pop();
  ok(riderAll && driverSig && driverSig === riderAll[1], 'driver draws exactly the route the rider listed as option 2: rider ' + JSON.stringify(riderAll) + ' driver ' + driverSig);
  ok(dp.length >= 1, 'driver map draws a route ' + JSON.stringify(dp));
  await shot(driver, 'kafr-taha-driver-route');
  await fetch('http://localhost:8888/__alts?on=0');
} catch (e) { ok(false, 'ABORT ' + e.message.split('\n')[0]); }
console.log('SUMMARY', passed, 'passed,', problems.length, 'failed'); problems.forEach((x) => console.log(' -', x));
await b.close();
