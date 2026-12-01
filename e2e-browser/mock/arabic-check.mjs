import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
const BASE = 'http://localhost:8090';
const SHOTS = process.env.SHOTS ?? '/tmp/shots-ar';
mkdirSync(SHOTS, { recursive: true });
const TS = Date.now();
const ALLOW = /^(Ryde|Stripe|Google|EGP|OTP|DL|PL|Toyota|Corolla|White|XL|MailHog|JPG|PNG|WEBP|MB|km|m|id|https?|localhost|com|test|t|e2e)$/i;
const found = new Map();
const scan = async (p, label) => {
  const items = await p.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode; const el = n.parentElement;
      if (!el || ['SCRIPT', 'STYLE'].includes(el.tagName)) continue;
      if (el.closest('.leaflet-container') || el.closest('[data-place]') || el.closest('.search-result') || el.closest('[data-testid=loc-place]') || el.closest('[data-testid=pickup-label]')) continue;
      const r = el.getBoundingClientRect(); if (r.width === 0 && r.height === 0) continue;
      const t = n.textContent.trim(); if (t) out.push(['text', t]);
    }
    for (const el of document.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) {
      if (el.closest('.leaflet-container')) continue;
      for (const a of ['placeholder', 'aria-label', 'title', 'alt']) { const v = el.getAttribute(a); if (v) out.push([a, v]); }
    }
    return out;
  });
  for (const [kind, t] of items) {
    const words = (t.match(/[A-Za-z]{2,}/g) ?? []).filter((w) => !ALLOW.test(w));
    if (words.length && !/@/.test(t)) { const k = `${kind}: ${t.slice(0, 90)}`; if (!found.has(k)) found.set(k, label); }
  }
};
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const mk = async (w = 1280, h = 800) => { const c = await b.newContext({ viewport: { width: w, height: h }, geolocation: { latitude: 30.19, longitude: 31.31, accuracy: 20 }, permissions: ['geolocation'] }); await c.addInitScript(() => localStorage.setItem('rh.lang', 'ar')); return c; };
const errors = [];
const watch0 = 1; const watch = (p, l) => p.on('pageerror', (e) => errors.push(`${l}: ${e.message}`));
async function signup(p, role, n) {
  p.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) console.log('NET', r.status(), r.request().method(), r.url(), r.request().postData()?.slice(0,120)); });
  p.on('console', (m) => console.log('CONSOLE', m.text().slice(0,200)));
  const u = { email: `${role}_${n}_${TS}@t.test`, pass: 'Password123!' };
  await p.goto(`${BASE}/register`, { waitUntil: 'networkidle' }); await scan(p, 'register'); await p.screenshot({ path: `${SHOTS}/register.png` });
  await p.click(role === 'DRIVER' ? '[role=radiogroup] button:nth-child(2)' : '[role=radiogroup] button:nth-child(1)');
  for (const id of ['#name','#email','#phone','#password']) { await p.focus(id); await p.fill(id, 'x'); await p.fill(id, ''); } await p.fill('#email','bad'); await p.click('#name'); await p.waitForTimeout(400); await scan(p, 'register-validation');
  await p.fill('#name', role + ' ' + n); await p.fill('#email', u.email); await p.fill('#phone', '+201000000001'); await p.fill('#password', u.pass);
  await p.click('button.submit'); await p.waitForTimeout(1500); await p.screenshot({ path: SHOTS + '/after-submit.png' }); await p.waitForURL(/verify/, { timeout: 8000 }); await scan(p, 'verify'); await p.screenshot({ path: `${SHOTS}/verify.png` });
  
  await p.fill('#otp', '123456'); await p.click('button.submit'); await p.waitForTimeout(1500);
  if (/login|verify/.test(p.url())) { if (!/login/.test(p.url())) await p.goto(`${BASE}/login`); await p.fill('#email', u.email); await p.fill('#password', 'wrong-pass'); await p.click('button.submit'); await p.waitForTimeout(800); await scan(p, 'login-error'); await p.screenshot({ path: `${SHOTS}/login-error.png` }); await p.fill('#password', u.pass); await p.click('button.submit'); }
  await p.waitForSelector('.bottom-nav', { timeout: 15000 });
}
try {
  const rc = await mk(); const rider = await rc.newPage(); watch(rider, 'rider');
  await signup(rider, 'RIDER', 1);
  await rider.waitForTimeout(2000); await scan(rider, 'rider-home'); await rider.screenshot({ path: `${SHOTS}/rider-home.png` });
  await rider.click('[data-testid=rider-locate]'); await rider.waitForSelector('[data-testid=loc-yes]', { timeout: 15000 }); await scan(rider, 'rider-confirm'); await rider.screenshot({ path: `${SHOTS}/rider-confirm.png` });
  await rider.click('[data-testid=loc-yes]'); await rider.waitForTimeout(800);
  await rider.keyboard.type('شارع الجامع ابو المعاطي', { delay: 30 }).catch(() => {});
  await rider.waitForTimeout(2500); await scan(rider, 'rider-search'); await rider.screenshot({ path: `${SHOTS}/rider-search.png` });
  const box = await rider.locator('.leaflet-container').boundingBox();
  await rider.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.3);
  await rider.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 30000 });
  await rider.waitForTimeout(1500); await scan(rider, 'rider-vehicles'); await rider.screenshot({ path: `${SHOTS}/rider-vehicles.png` });
  await rider.click('[data-vehicle=STANDARD]'); await rider.click('[data-testid=vehicle-continue]'); await rider.waitForTimeout(1500); await scan(rider, 'rider-estimate'); await rider.screenshot({ path: `${SHOTS}/rider-estimate.png` });
  for (const sel of ['[data-testid=request-ride]', 'button:has-text("اطلب")']) { if (await rider.locator(sel).count()) { await rider.locator(sel).first().click().catch(() => {}); break; } }
  await rider.waitForTimeout(1500); await scan(rider, 'rider-request'); await rider.screenshot({ path: `${SHOTS}/rider-request.png` });
  for (const path of ['/profile', '/history', '/earnings']) { await rider.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {}); await rider.waitForTimeout(800); await scan(rider, 'rider' + path); await rider.screenshot({ path: `${SHOTS}/rider${path.replace('/', '-')}.png` }); }
  const dc = await mk(390, 800); const driver = await dc.newPage(); watch(driver, 'driver');
  await signup(driver, 'DRIVER', 1);
  await driver.waitForTimeout(1500); await scan(driver, 'driver-setup'); await driver.screenshot({ path: `${SHOTS}/driver-setup.png` });
  await driver.focus('#plate'); await driver.fill('#plate','x'); await driver.fill('#plate',''); await driver.click('#lic'); await driver.waitForTimeout(400); await scan(driver, 'driver-setup-validation');
  await driver.fill('#lic', 'DL-' + TS); await driver.click('[data-vehicle=STANDARD]'); await driver.fill('#plate', 'PL-' + TS); await driver.fill('#make', 'Toyota'); await driver.fill('#model', 'Corolla'); await driver.fill('#color', 'White');
  await driver.click('button.cta').catch(() => {}); await driver.waitForTimeout(1500); await scan(driver, 'driver-after-vehicle'); await driver.screenshot({ path: `${SHOTS}/driver-after-vehicle.png` });
  await driver.goto(BASE + '/earnings', { waitUntil: 'networkidle' }); await driver.waitForTimeout(600); await scan(driver, 'driver-earnings');
} catch (e) { console.log('SCRIPT ERROR', e.message.split('\n')[0]); }
console.log('--- English text still visible in Arabic UI ---');
for (const [k, l] of found) console.log(`[${l}] ${k}`);
console.log('page errors:', errors.length, errors.slice(0, 3));
await b.close();
