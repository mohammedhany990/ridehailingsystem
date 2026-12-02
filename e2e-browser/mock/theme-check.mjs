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


const dump = (p) => p.evaluate(() => { const e = document.querySelector('[data-testid=loc-no]'); const s = e && getComputedStyle(e); return e ? { bg: s.backgroundColor, color: s.color, cls: e.className } : null; });
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 30.0746, longitude: 31.2047, accuracy: 1745 }, permissions: ['geolocation'] });
  const p = await ctx.newPage(); watch(p, 'r');
  await signup(p, 'RIDER', 9);
  await p.waitForSelector('[data-testid=rider-locate]');
  for (const theme of ['dark', 'light']) {
    await p.evaluate((t) => { localStorage.setItem('rh.theme', t); document.documentElement.setAttribute('data-theme', t); }, theme);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=rider-locate]');
    await p.context().setGeolocation({ latitude: 30.0746, longitude: 31.2047, accuracy: 1745 });
    await p.click('[data-testid=rider-locate]'); await p.waitForSelector('[data-testid=loc-no]', { timeout: 15000 }); await p.waitForTimeout(3000);
    console.log(theme, JSON.stringify(await dump(p)));
    await p.screenshot({ path: `/tmp/theme-${theme}.png` });
  }
} catch (e) { console.log('ABORT', e.message.split('\n')[0]); }
await b.close();
