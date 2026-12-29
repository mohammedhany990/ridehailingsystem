import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = 'http://localhost:8090';
const API = 'http://localhost:8888';
const SHOTS = process.env.SHOTS ?? '/downloads';
mkdirSync(SHOTS, { recursive: true });
const TS = Date.now();
const problems = [];
let passed = 0;
const ok = (c, m) => { if (c) { passed++; console.log('PASS', m); } else { problems.push(m); console.log('FAIL', m); } return c; };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

async function signup(p, n) {
  const u = { email: `unpaid_${n}_${TS}@t.test`, pass: 'Password123!' };
  await p.goto(`${BASE}/register`, { waitUntil: 'networkidle' });
  await p.click('.role-switch button:first-child');
  await p.fill('#name', 'Rider ' + n);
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

async function token(p) {
  return p.evaluate(() => localStorage.getItem('rh.access_token'));
}

async function seed(p, status = 'PENDING') {
  const t = await token(p);
  const r = await fetch(`${API}/__seed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ status }),
  });
  return r.json();
}

async function payState(p, rideId, status) {
  const t = await token(p);
  const r = await fetch(`${API}/__paystate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
    body: JSON.stringify({ rideId, status }),
  });
  return r.json();
}

const ALL = [
  { name: 'en-dark-desktop', w: 1280, h: 800, theme: 'dark', lang: 'en' },
  { name: 'en-light-desktop', w: 1280, h: 800, theme: 'light', lang: 'en' },
  { name: 'en-dark-phone', w: 390, h: 844, theme: 'dark', lang: 'en' },
  { name: 'en-light-phone', w: 390, h: 844, theme: 'light', lang: 'en' },
  { name: 'ar-dark-desktop', w: 1280, h: 800, theme: 'dark', lang: 'ar' },
  { name: 'ar-light-desktop', w: 1280, h: 800, theme: 'light', lang: 'ar' },
  { name: 'ar-dark-phone', w: 390, h: 844, theme: 'dark', lang: 'ar' },
  { name: 'ar-light-phone', w: 390, h: 844, theme: 'light', lang: 'ar' },
];
const only = (process.env.COMBOS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const combos = only.length ? ALL.filter((c) => only.includes(c.name)) : ALL;

try {
  let i = 0;
  for (const c of combos) {
    i++;
    const ctx = await b.newContext({ viewport: { width: c.w, height: c.h }, locale: c.lang === 'ar' ? 'ar-EG' : 'en-US' });
    await ctx.addInitScript(([t, l]) => {
      localStorage.setItem('rh.theme', t);
      localStorage.setItem('rh.lang', l);
    }, [c.theme, c.lang]);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => ok(false, `${c.name}: page error ${e.message}`));
    await signup(p, i);

    const seeded = await seed(p, 'PENDING');
    await p.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    const banner = p.locator('[data-testid=unpaid-banner]');
    await banner.waitFor({ timeout: 20000 });
    const bannerText = (await banner.innerText()).replace(/\s+/g, ' ').trim();
    ok(/55/.test(bannerText), `${c.name}: home banner shows the amount owed (${bannerText})`);
    ok(await p.locator('[data-testid=pay-ride]').count() === 1, `${c.name}: home banner offers a pay button`);
    if (c.lang === 'ar') {
      const dir = await p.evaluate(() => document.documentElement.getAttribute('dir'));
      const box = await banner.boundingBox();
      const win = await p.evaluate(() => window.innerWidth);
      ok(dir === 'rtl', `${c.name}: document direction is rtl (${dir})`);
      ok(box && Math.abs(box.x + box.width / 2 - win / 2) < win / 2, `${c.name}: banner is laid out in the rtl flow`);
    }
    await p.screenshot({ path: `${SHOTS}/unpaid-home-${c.name}.png` });

    await p.click('[data-testid=pay-ride]');
    await p.waitForSelector('[data-testid=pay-paid]', { timeout: 20000 });
    const after = await (await fetch(`${API}/__payments`)).json();
    const paidRow = after.find((x) => x.rideId === seeded.rideId);
    ok(paidRow?.status === 'SUCCEEDED', `${c.name}: the seeded ride is settled after paying from home`);
    await p.screenshot({ path: `${SHOTS}/unpaid-home-paid-${c.name}.png` });

    const second = await seed(p, 'PENDING');
    await p.goto(`${BASE}/trips/${second.rideId}/replay`, { waitUntil: 'networkidle' });
    await p.waitForSelector('[data-testid=pay-ride]', { timeout: 20000 });
    const tripText = (await p.locator('.panel').innerText()).replace(/\s+/g, ' ').trim();
    ok(!/Not paid yet|لسه ما اتدفعتش/.test(tripText), `${c.name}: the trip page no longer dead-ends on a not-paid line`);
    await p.screenshot({ path: `${SHOTS}/unpaid-trip-${c.name}.png` });
    await p.click('[data-testid=pay-ride]');
    await p.waitForSelector('[data-testid=trip-paid]', { timeout: 20000 });
    ok(await p.locator('[data-testid=pay-ride]').count() === 0, `${c.name}: the pay button is gone once the trip is paid`);
    const fareText = (await p.locator('.panel .fare').first().innerText()).replace(/\s+/g, ' ').trim();
    const paidText = (await p.locator('[data-testid=trip-paid]').innerText()).replace(/\s+/g, ' ').trim();
    ok(paidText.includes(fareText), `${c.name}: the paid line repeats the fare above it exactly (${fareText} inside ${paidText})`);
    ok(c.lang === 'ar'
      ? /ج\.م/.test(paidText) && !/EGP/.test(paidText)
      : /EGP/.test(paidText) && !/ج\.م/.test(paidText),
      `${c.name}: the paid line uses this language's currency word (${paidText})`);
    await p.screenshot({ path: `${SHOTS}/unpaid-trip-paid-${c.name}.png` });
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForSelector('[data-testid=trip-paid]', { timeout: 20000 });
    ok(await p.locator('[data-testid=pay-ride]').count() === 0, `${c.name}: a paid trip never offers payment again after a reload`);
    await ctx.close();
  }

  if (process.env.STATES) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { localStorage.setItem('rh.theme', 'dark'); localStorage.setItem('rh.lang', 'en'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => ok(false, `states: page error ${e.message}`));
  await signup(p, 99);

  const failed = await seed(p, 'FAILED');
  await p.goto(`${BASE}/trips/${failed.rideId}/replay`, { waitUntil: 'networkidle' });
  await p.waitForSelector('[data-testid=pay-note-failed]', { timeout: 20000 });
  ok(/Try again/.test(await p.locator('[data-testid=pay-ride]').innerText()), 'failed payment: the button offers a retry');
  await p.screenshot({ path: `${SHOTS}/unpaid-state-failed.png` });

  const progress = await seed(p, 'REQUIRES_CONFIRMATION');
  await p.goto(`${BASE}/trips/${progress.rideId}/replay`, { waitUntil: 'networkidle' });
  await p.waitForSelector('[data-testid=pay-note-progress]', { timeout: 20000 });
  ok(/Finish paying/.test(await p.locator('[data-testid=pay-ride]').innerText()), 'payment in progress: the button offers to finish it');
  await p.screenshot({ path: `${SHOTS}/unpaid-state-progress.png` });
  await p.click('[data-testid=pay-ride]');
  await p.waitForSelector('[data-testid=trip-paid]', { timeout: 20000 });
  ok(true, 'payment in progress: finishing it settles the ride');

  await ctx.close();
  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => ok(false, `settled: page error ${e.message}`));
  await signup(p2, 100);
  const home = await seed(p2, 'PENDING');
  await p2.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await p2.waitForSelector('[data-testid=unpaid-banner]', { timeout: 20000 });
  await payState(p2, home.rideId, 'SUCCEEDED');
  await p2.reload({ waitUntil: 'networkidle' });
  await p2.waitForTimeout(1500);
  ok(await p2.locator('[data-testid=unpaid-banner]').count() === 0, 'a settled ride is not offered again on home');
  await ctx2.close();
  }
} finally {
  await b.close();
}

console.log(problems.length === 0 ? `ALL OK (${passed} checks)` : `${problems.length} FAILED of ${passed + problems.length}`);
process.exit(problems.length === 0 ? 0 : 1);
