import { chromium } from 'playwright';

const BASE = 'http://localhost:8090';
const API = 'http://localhost:8888';
const TS = Date.now();
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const GOOD = { latitude: 30.0459, longitude: 31.2350, accuracy: 20 };

async function signup(p, n) {
  const u = { email: `flow_${n}_${TS}@t.test`, pass: 'Password123!' };
  await p.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
  await p.click('.role-switch button:first-child');
  await p.fill('#name', 'Flow ' + n);
  await p.fill('#email', u.email);
  await p.fill('#phone', '+201000000001');
  await p.fill('#password', u.pass);
  await p.click('button.submit');
  await p.waitForURL(/verify/);
  await p.fill('#otp', '123456');
  await p.click('button.submit');
  await p.waitForTimeout(1500);
  if (/login|verify/.test(p.url())) {
    if (!/login/.test(p.url())) await p.goto(`${BASE}/login`);
    await p.fill('#email', u.email);
    await p.fill('#password', u.pass);
    await p.click('button.submit');
  }
  await p.waitForSelector('.bottom-nav', { timeout: 20000 });
  return u;
}

async function flow(p, label) {
  await p.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.locate-btn', { timeout: 20000 });
  const banner = await p.locator('[data-testid=unpaid-banner]').count();
  await p.click('.locate-btn');
  await p.waitForSelector('[data-testid=loc-yes]', { timeout: 15000 }).catch(() => {});
  if (await p.locator('[data-testid=loc-yes]').count()) await p.click('[data-testid=loc-yes]');
  await p.waitForSelector('.hint-card >> text=Dropoff', { timeout: 15000 });
  await p.waitForTimeout(1300);
  const mb = await p.locator('.map-host').boundingBox();
  const x = mb.x + mb.width / 2 + Math.min(120, mb.width / 4);
  const y = mb.y + mb.height / 2 - 80;
  const hit = await p.evaluate(([px, py]) => {
    const el = document.elementFromPoint(px, py);
    return el ? `${el.tagName}.${(el.className || '').toString().slice(0, 40)}` : 'none';
  }, [x, y]);
  await p.mouse.click(x, y);
  const gotSheet = await p.waitForSelector('[data-testid=vehicle-sheet] .tier', { timeout: 8000 }).then(() => true).catch(() => false);
  console.log(`${label}: banner=${banner} clickAt=${Math.round(x)},${Math.round(y)} elementAtPoint=${hit} vehicleSheet=${gotSheet}`);
  await p.screenshot({ path: `/downloads/flow-${label}.png` });
  return gotSheet;
}

const sizes = [
  { name: 'desktop', w: 1280, h: 800 },
  { name: 'phone', w: 390, h: 844 },
  { name: 'small-phone', w: 360, h: 640 },
];
let bad = 0;
for (const [i, sz] of sizes.entries()) {
  const ctxA = await b.newContext({ viewport: { width: sz.w, height: sz.h }, geolocation: GOOD, permissions: ['geolocation'] });
  const pA = await ctxA.newPage();
  await signup(pA, 10 + i);
  const plain = await flow(pA, `${sz.name}-no-unpaid`);
  await ctxA.close();

  const ctxB = await b.newContext({ viewport: { width: sz.w, height: sz.h }, geolocation: GOOD, permissions: ['geolocation'] });
  const pB = await ctxB.newPage();
  await signup(pB, 20 + i);
  const t = await pB.evaluate(() => localStorage.getItem('rh.access_token'));
  await fetch(`${API}/__seed`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify({ status: 'PENDING' }) });
  const withBanner = await flow(pB, `${sz.name}-with-unpaid`);
  const box = await pB.locator('[data-testid=unpaid-banner]').boundingBox().catch(() => null);
  console.log(`${sz.name}: bannerBox=${box ? Math.round(box.y) + '..' + Math.round(box.y + box.height) : 'none'}`);
  await ctxB.close();
  if (!plain || !withBanner) bad++;
}
console.log(bad === 0 ? 'FLOW OK' : `FLOW BROKEN on ${bad} case(s)`);
await b.close();
process.exit(bad === 0 ? 0 : 1);
