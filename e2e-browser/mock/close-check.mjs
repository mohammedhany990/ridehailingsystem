import { chromium } from 'playwright';
const BASE = 'http://localhost:8090';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const c = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 30.3125, longitude: 31.3176, accuracy: 20 }, permissions: ['geolocation'] });
const EM = `c${Date.now()}@t.test`;
const p = await c.newPage(); p.setDefaultTimeout(15000);
await p.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
await p.click('text=I want a ride'); await p.fill('#name', 'Close'); await p.fill('#email', EM); await p.fill('#phone', '+201000000001'); await p.fill('#password', 'Password123!');
await p.click('button.submit'); await p.waitForURL(/verify/); await p.fill('#otp', '123456'); await p.click('button.submit'); await p.waitForTimeout(1500);
if (/login|verify/.test(p.url())) { if (!/login/.test(p.url())) await p.goto(`${BASE}/login`); await p.fill('#email', EM); await p.fill('#password', 'Password123!'); await p.click('button.submit'); }
await p.waitForSelector('[data-testid=rider-locate]'); await p.click('[data-testid=rider-locate]'); await p.click('[data-testid=loc-yes]');
await p.waitForSelector('#destination-search'); await p.waitForTimeout(2000);
const mb = await p.locator('.map-host').boundingBox();
for (const [dx, dy] of [[3, 3]]) {
  await p.mouse.click(mb.x + mb.width / 2 + dx, mb.y + mb.height / 2 + dy); await p.waitForTimeout(1200);
  console.log(dx, dy, 'error', await p.locator('[data-testid=trip-error]').count(), 'sheet', await p.locator('.sheet').count(), 'stage-dropoff', await p.locator('.hint-card >> text=Dropoff').count());
  await p.screenshot({ path: `/tmp/shots/close-${dx}.png` });
}
await p.mouse.click(mb.x + mb.width / 2 + 300, mb.y + mb.height / 2 - 150); await p.waitForTimeout(3000);
console.log('far tap sheet', await p.locator('.sheet').count(), 'error', await p.locator('[data-testid=trip-error]').count());
await p.screenshot({ path: '/tmp/shots/close-far.png' });
await b.close();
