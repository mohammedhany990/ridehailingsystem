import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = 'http://localhost:8090';
const OUT = '/tmp/admin-final';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

async function signIn(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#email', { timeout: 20000 });
  await page.fill('#email', 'ops@ryde.local');
  await page.fill('#password', 'RydeAdmin!2026');
  await page.click('button.submit');
  await page.waitForTimeout(2500);
  if (/change-password/.test(page.url())) {
    await page.fill('#current', 'RydeAdmin!2026');
    await page.fill('#next', 'Ryde-Ops-2026!');
    await page.click('[data-testid=change-password-submit]');
    await page.waitForTimeout(2500);
  }
}

const desktop = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await desktop.newPage();

await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#email', { timeout: 20000 });
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/admin-login.png` });

await page.fill('#email', 'ops@ryde.local');
await page.fill('#password', 'RydeAdmin!2026');
await page.click('button.submit');
await page.waitForTimeout(2500);
if (/change-password/.test(page.url())) {
  await page.fill('#current', 'RydeAdmin!2026');
  await page.fill('#next', 'Ryde-Ops-2026!');
  await page.click('[data-testid=change-password-submit]');
  await page.waitForTimeout(2500);
}

await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=admin-tab-rides]', { timeout: 20000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/overview-desktop.png` });

await page.click('[data-testid=admin-tab-audit]');
await page.waitForSelector('[data-testid=audit-list]', { timeout: 20000 });
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/audit-desktop.png` });

const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const mp = await phone.newPage();
await signIn(mp);
await mp.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
await mp.waitForSelector('[data-testid=admin-tab-rides]', { timeout: 20000 });
await mp.waitForTimeout(1200);
await mp.screenshot({ path: `${OUT}/overview-390.png` });

await browser.close();
console.log('shots written to', OUT);
