import { chromium } from 'playwright';
const BASE = 'http://localhost:8090';
const TS = Date.now();
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function session(label, setup) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 30.19, longitude: 31.31, accuracy: 25 }, permissions: ['geolocation'] });
  if (setup) await ctx.addInitScript(setup);
  const p = await ctx.newPage();
  const u = { email: `g${label}_${TS}@t.test`, pass: 'Password123!' };
  await p.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
  await p.fill('#name', 'Geo ' + label); await p.fill('#email', u.email); await p.fill('#phone', '+201000000001'); await p.fill('#password', u.pass);
  await p.click('button.submit'); await p.waitForURL(/verify/); await p.fill('#otp', '123456'); await p.click('button.submit'); await p.waitForTimeout(1500);
  if (/login|verify/.test(p.url())) { if (!/login/.test(p.url())) await p.goto(`${BASE}/login`); await p.fill('#email', u.email); await p.fill('#password', u.pass); await p.click('button.submit'); }
  await p.waitForSelector('[data-testid=rider-locate]', { timeout: 15000 });
  return p;
}
const state = async (p) => p.evaluate(() => ({
  card: document.querySelector('.hint-card')?.innerText?.replace(/\s+/g, ' ').slice(0, 220),
  place: document.querySelector('[data-testid=loc-place]')?.innerText,
  diag: document.querySelector('[data-testid=loc-diag]')?.innerText,
}));

const sn = (p) => p.evaluate(() => ({ state: document.querySelector('[data-testid=loc-card]')?.dataset.state, text: document.querySelector('[data-testid=loc-card]')?.innerText?.replace(/\s+/g,' '),
  yesPrimary: document.querySelector('[data-testid=loc-yes]')?.classList.contains('yes'), noPrimary: document.querySelector('[data-testid=loc-no]')?.classList.contains('yes'), last: !!document.querySelector('[data-testid=loc-last]') }));
let p = await session('coarse');
await p.context().setGeolocation({ latitude: 30.0746, longitude: 31.2047, accuracy: 1745 });
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(9500);
console.log('COARSE-nosaved', JSON.stringify(await sn(p)));
await p.screenshot({ path: '/tmp/geo-coarse.png' });
await p.click('[data-testid=loc-no]'); await p.waitForTimeout(400);
console.log('AFTER-CHOOSE', JSON.stringify(await sn(p)));
await p.evaluate(() => localStorage.setItem('rh.lang', 'ar'));
await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=rider-locate]');
await p.context().setGeolocation({ latitude: 30.0746, longitude: 31.2047, accuracy: 1745 }); await p.waitForTimeout(500);
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(9500);
console.log('AR-coarse', JSON.stringify(await sn(p)));
await p.screenshot({ path: '/tmp/geo-coarse-ar.png' });
await b.close();
