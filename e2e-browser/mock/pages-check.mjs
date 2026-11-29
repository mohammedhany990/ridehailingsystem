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


const LATIN = (t) => [...new Set((t.match(/[A-Za-z][A-Za-z']{3,}/g) ?? []).filter((w) => !/^(Ryde|Stripe|Brave|Chrome|Firefox|Safari|Linux|CVC|test|rider|driver|RIDER|DRIVER|Card|EGP|Payment)$/i.test(w)))];
async function audit(p, tag, ar) {
  await p.waitForTimeout(500);
  const sw = await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  ok(sw, `${tag}: no horizontal scroll`);
  const txt = await p.evaluate(() => document.body.innerText);
  if (ar) { const w = LATIN(txt); ok(w.length === 0, `${tag}: no English left in Arabic mode ${w.join(',')}`); }
  const bad = await p.evaluate(() => [...document.querySelectorAll('button,a,h1,h2,p,span,strong,label')].filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow === 'hidden' && getComputedStyle(e).textOverflow !== 'ellipsis').map((e) => e.textContent.trim().slice(0, 30)));
  ok(bad.length === 0, `${tag}: no clipped text ${bad.join('|')}`);
}
try {
  const rc = await mk(); const rider = await rc.newPage(); rider.setDefaultTimeout(12000); watch(rider, 'rider');
  const dc = await mk(); const driver = await dc.newPage(); driver.setDefaultTimeout(12000); watch(driver, 'driver');
  await signup(rider, 'RIDER', 9); await signup(driver, 'DRIVER', 9);
  await driverSetup(driver, 'STANDARD', 'p' + TS);
  await driver.waitForSelector('[data-testid=driver-locate]'); await driver.waitForTimeout(1500);
  await driver.click('[data-testid=driver-locate]'); await driver.waitForSelector('[data-testid=loc-yes]'); await driver.click('[data-testid=loc-yes]');
  await driver.click('button:has-text("Go online")'); await driver.waitForSelector('.pill');
  async function riderRequest() {
    if (!/\/$/.test(rider.url())) await rider.goto(`${BASE}/`, { waitUntil: 'networkidle' }); await rider.waitForSelector('[data-testid=rider-locate]'); await rider.waitForTimeout(1500);
    if (await rider.locator('#destination-search').count() === 0 && await rider.locator('[data-testid=rider-locate]').count()) {
      if (await rider.locator('text=error code').count()) console.log('NOTE first auto-locate error shown:', await rider.locator('text=error code').first().textContent()); await rider.click('[data-testid=rider-locate]'); await rider.waitForTimeout(800); if (await rider.locator('[data-testid=loc-yes]').count()) await rider.click('[data-testid=loc-yes]'); }
    console.log('STEP pickup done'); await rider.waitForSelector('#destination-search'); await rider.click('#destination-search'); await rider.keyboard.type('tahrir', { delay: 40 });
    await rider.waitForSelector('.search-result'); await rider.locator('.search-result').first().click();
    await rider.waitForSelector('[data-testid=dest-confirm-btn]'); await rider.click('[data-testid=dest-confirm-btn]');
    await riderPickVehicle(rider);
    await rider.click('.sheet .cta');
  }
  // cancel flow
  await riderRequest(); await rider.waitForTimeout(2500); await shot(rider, 'p01-searching');
  const cancelBtn = rider.locator('button.ghost.danger');
  ok(await cancelBtn.count() >= 1, 'rider: cancel button visible while waiting for a driver');
  await cancelBtn.first().click(); await rider.waitForTimeout(2500); await shot(rider, 'p02-cancelled');
  ok(await rider.locator('button.ghost.danger').count() === 0, 'rider: after cancel the waiting UI is gone');
  ok(await rider.locator('#destination-search, [data-testid=rider-locate]').count() >= 1, 'rider: back at the start screen after cancel');
  await driver.waitForTimeout(3000); ok(await driver.locator('.request-card').count() === 0, 'driver: cancelled request not offered');
  // full ride
  console.log('STEP full ride; rider url', rider.url(), 'dest input', await rider.locator('#destination-search').count());
  await riderRequest(); await driver.waitForSelector('.request-card', { timeout: 40000 }); await driver.click('.request-card .cta');
  await driver.waitForSelector('button:has-text("Start trip")'); await driver.click('button:has-text("Start trip")');
  await driver.waitForSelector('button:has-text("Complete trip")'); await driver.click('button:has-text("Complete trip")');
  await driver.waitForSelector('text=Trip completed');
  await rider.waitForSelector('button:has-text("Pay (test mode)")', { timeout: 25000 }); await rider.click('button:has-text("Pay (test mode)")'); await rider.waitForTimeout(1500);
  await rider.locator('.star').nth(4).click(); await rider.click('.rate-submit'); await rider.waitForTimeout(500);
  await driver.locator('.star').nth(3).click(); await driver.click('button:has-text("Submit")').catch(() => {});
  // pages
  for (const [pg, tag, paths] of [[rider, 'rider', ['/trips', '/profile']], [driver, 'driver', ['/trips', '/profile', '/earnings']]]) {
    for (const [ar, light] of [[false, false], [true, true], [false, true], [true, false]]) {
      await pg.goto(`${BASE}/`, { waitUntil: 'networkidle' });
      const isAr = await pg.evaluate(() => document.documentElement.dir === 'rtl'); if (isAr !== ar) { await pg.click('button[aria-label=language]'); await pg.waitForTimeout(300); }
      const isLight = await pg.evaluate(() => document.documentElement.getAttribute('data-theme') === 'light'); if (isLight !== light) { await pg.click(`button[aria-label=theme]`); await pg.waitForTimeout(300); }
      for (const path of paths) {
        await pg.goto(BASE + path, { waitUntil: 'networkidle' }); await pg.waitForTimeout(300);
        const name = `${tag}${path.replace('/', '-')}-${ar ? 'ar' : 'en'}-${light ? 'light' : 'dark'}`;
        await shot(pg, 'pg-' + name); await audit(pg, name, ar);
      }
    }
  }
  const t = await rider.evaluate(() => (location.href, 1)); 
  await rider.goto(BASE + '/trips', { waitUntil: 'networkidle' });
  const rows = await rider.locator('main a, .trip, .card, li').count(); ok(rows >= 1, 'rider: trips page lists rides (' + rows + ')');
  console.log('RIDER TRIPS TEXT:', (await rider.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 400));
  await driver.goto(BASE + '/earnings', { waitUntil: 'networkidle' });
  console.log('DRIVER EARNINGS TEXT:', (await driver.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 400));
  await rider.goto(BASE + '/profile', { waitUntil: 'networkidle' });
  console.log('RIDER PROFILE TEXT:', (await rider.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 500));
} catch (e) { ok(false, 'ABORT ' + e.message.split('\n').slice(0,3).join(' ') + ' @' + (e.stack.split('\n').find((l) => l.includes('pages-check')) ?? '')); for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/ABORT-${Math.random().toString(36).slice(2, 5)}.png` }).catch(() => {}); }
console.log(`\nSUMMARY ${passed} passed, ${problems.length} failed`); problems.forEach((x) => console.log(' - ' + x));
await b.close();
