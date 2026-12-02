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
// 1 good fix
let p = await session('good');
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(3500);
console.log('GOOD', JSON.stringify(await state(p)));
await p.screenshot({ path: '/tmp/geo-good.png' });
// 2 saved central Cairo then locate again
await p.evaluate(() => localStorage.setItem('ryde.manualLocation', JSON.stringify({ lat: 30.0444, lng: 31.2357, label: 'Cairo centre' })));
await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(3000);
console.log('SAVED-CAIRO then locate', JSON.stringify(await state(p)));
await p.screenshot({ path: '/tmp/geo-saved.png' });
// 3 denied
p = await session('denied', () => { navigator.geolocation.watchPosition = (ok, err) => { setTimeout(() => err({ code: 1, PERMISSION_DENIED: 1, message: 'denied' }), 100); return 1; }; });
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(1500);
console.log('DENIED', JSON.stringify(await state(p)));
// 4 brave-like unavailable
p = await session('brave', () => { navigator.geolocation.watchPosition = (ok, err) => { setTimeout(() => err({ code: 2, PERMISSION_DENIED: 1, message: 'Network location provider at https://www.googleapis.com/: No Content.' }), 300); return 1; }; });
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(1500);
console.log('BRAVE-LIKE', JSON.stringify(await state(p)));
await p.screenshot({ path: '/tmp/geo-brave.png' });
// 5 slow (never answers)
p = await session('slow', () => { navigator.geolocation.watchPosition = () => 1; });
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(9500);
console.log('SLOW', JSON.stringify(await state(p)));
p = await session('coarse');
await p.context().setGeolocation({ latitude: 30.0746, longitude: 31.2047, accuracy: 1745 });
await p.evaluate(() => localStorage.setItem('ryde.manualLocation', JSON.stringify({ lat: 30.19, lng: 31.31, label: 'Shebin' })));
await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=rider-locate]');
await p.evaluate(() => localStorage.removeItem('ryde.manualLocation'));
await p.evaluate(() => localStorage.setItem('ryde.manualLocation', JSON.stringify({ lat: 30.19, lng: 31.31, label: 'Shebin' })));
await p.evaluate(() => { const g = navigator.geolocation; });
await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(1500);
console.log('COARSE-saved-used', JSON.stringify(await state(p)));
await p.click('[data-testid=loc-redetect]').catch(()=>{}); await p.waitForTimeout(3500);
console.log('COARSE', JSON.stringify(await state(p)), 'last=', await p.locator('[data-testid=loc-last]').count(), 'yesPrimary=', await p.locator('[data-testid=loc-yes].yes').count(), 'noPrimary=', await p.locator('[data-testid=loc-no].yes').count());
await p.screenshot({ path: '/tmp/geo-coarse.png' });
await p.click('[data-testid=loc-last]'); await p.waitForTimeout(500);
console.log('LAST', JSON.stringify(await state(p)), await p.locator('[data-testid=loc-saved-label]').innerText());
await p.evaluate(() => localStorage.setItem('rh.lang','ar')); await p.reload({ waitUntil: 'networkidle' });
await p.waitForSelector('[data-testid=rider-locate]'); await p.click('[data-testid=rider-locate]'); await p.waitForTimeout(1500);
await p.click('[data-testid=loc-redetect]').catch(()=>{}); await p.waitForTimeout(3500);
console.log('AR', JSON.stringify(await state(p)));
await p.screenshot({ path: '/tmp/geo-coarse-ar.png' });
await b.close();
