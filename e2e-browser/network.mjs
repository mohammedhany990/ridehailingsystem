// Degraded-network behaviour on the real stack: a request that never answers, a slow server, a
// notification socket that cannot be reached, and a page reloaded in the middle of a ride. The rule
// every check here enforces is the same one: the screen says something a person can act on, and it
// never leaves a spinner running with nothing behind it.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const MAILHOG = process.env.MAILHOG_URL ?? 'http://localhost:8025';
const SHOTS = process.env.SHOTS_DIR ?? 'shots';
const TS = Date.now();
const PASS = 'Password123!';
const PICKUP = { lat: 30.0444, lng: 31.2357 };
const DEST = { lat: 30.0626, lng: 31.2497 };
// Text that only appears when something below the screen threw its contents at the page.
const RAW = /Http failure response|TimeoutError|TypeError|Cannot read prop|500 Internal Server Error|\[object Object\]|Failed to fetch|undefined is not/i;

mkdirSync(SHOTS, { recursive: true });

const problems = [];
const passed = [];
const note = (m) => { console.log('PASS ' + m); passed.push(m); };
const problem = (m) => { console.log('FAIL ' + m); problems.push(m); };
const expect = (cond, m) => { if (cond) note(m); else problem(m); return cond; };

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: res.status, json, text };
}

async function otpFor(email) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILHOG}/api/v2/messages?limit=50`);
    const data = await res.json();
    const msg = data.items.find((m) => `${m.To[0].Mailbox}@${m.To[0].Domain}` === email);
    if (msg) {
      let body = msg.Content.Body ?? '';
      const cte = (msg.Content.Headers['Content-Transfer-Encoding']?.[0] ?? '').toLowerCase();
      if (cte === 'base64') body = Buffer.from(body.replace(/[\r\n]/g, ''), 'base64').toString('utf8');
      else body = body.replace(/=\r?\n/g, '');
      const m = body.match(/id="otp-code">(\d{6})</) ?? body.match(/<td[^>]*>(\d{6})<\/td>/) ?? body.match(/<h1>(\d{6})<\/h1>/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`no OTP mail for ${email}`);
}

async function registerAndVerify(name, email, role) {
  for (let i = 0; i < 12; i++) {
    const res = await api('/api/auth/register', { method: 'POST', body: { name, email, phone: '01000000000', password: PASS, role } });
    if (res.status < 400) break;
    if (i === 11) throw new Error(`register ${role} ${email}: ${res.status} ${res.text.slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  const otp = await otpFor(email);
  const verify = await api('/api/auth/verify-email', { method: 'POST', body: { email, otp } });
  if (verify.status >= 400) throw new Error(`verify ${email}: ${verify.status} ${verify.text.slice(0, 200)}`);
}

async function loginToken(email) {
  for (let i = 0; i < 6; i++) {
    const res = await api('/api/auth/login', { method: 'POST', body: { email, password: PASS } });
    const token = res.json?.data?.accessToken;
    if (token) return { token, id: res.json?.data?.userId };
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`login ${email}`);
}

async function login(page, email) {
  if (!/\/login/.test(page.url())) await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#email', { timeout: 30000 });
  await page.fill('#email', email);
  await page.fill('#password', PASS);
  await page.click('button.submit');
  await page.waitForSelector('.bottom-nav', { timeout: 30000 });
}

async function noRawError(page, label) {
  const text = await page.evaluate(() => document.body.innerText);
  const hit = text.match(RAW);
  expect(!hit, `${label}: nothing raw from the failure is on the screen${hit ? ` (found "${hit[0]}")` : ''}`);
}

async function shot(page, name) {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const riderEmail = `net_rider_${TS}@e2e.test`;
const driverEmail = `net_driver_${TS}@e2e.test`;

await registerAndVerify('Net Rider', riderEmail, 'RIDER');
await registerAndVerify('Net Driver', driverEmail, 'DRIVER');
const riderAuth = await loginToken(riderEmail);
const driverAuth = await loginToken(driverEmail);

const profile = await api('/api/drivers', {
  method: 'POST',
  token: driverAuth.token,
  body: {
    licenseNumber: `NET-LIC-${TS}`,
    vehicle: { vehicleType: 'STANDARD', plateNumber: `NET-${String(TS).slice(-4)}`, make: 'Toyota', model: 'Corolla', color: 'White', year: 2021 },
  },
});
if (profile.status >= 400) throw new Error(`driver profile: ${profile.status} ${profile.text.slice(0, 200)}`);
await api('/api/drivers/me/online', { method: 'PUT', token: driverAuth.token });
await api('/api/location/update', {
  method: 'POST',
  token: driverAuth.token,
  body: { driverId: driverAuth.id, latitude: PICKUP.lat, longitude: PICKUP.lng },
});

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
page.on('pageerror', (e) => problem(`page error: ${e.message}`));

await login(page, riderEmail);

// 1. A request that never answers.
await page.route('**/api/rides/rider/history', () => {});
await page.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
let hangReported = true;
try {
  await page.waitForSelector('[data-testid=history-error]', { timeout: 35000 });
} catch {
  hangReported = false;
}
expect(hangReported, 'network: a request that never answers ends in a message instead of a spinner');
expect(await page.locator('[data-testid=history-retry]').count() === 1, 'network: the screen that could not load offers a retry');
await noRawError(page, 'network: the hung trips list');
await shot(page, 'network-01-hung-request');
await page.unroute('**/api/rides/rider/history');
await page.click('[data-testid=history-retry]');
await page.waitForSelector('[data-testid=history-error]', { state: 'detached', timeout: 30000 }).catch(() => {});
expect(await page.locator('[data-testid=history-error]').count() === 0, 'network: retrying the same screen succeeds once the server answers');

// 2. The notification socket cannot be reached: the poll has to carry the accept.
await page.route('**/ws/notifications/**', (route) => route.abort());
const rideRes = await api('/api/rides/request', {
  method: 'POST',
  token: riderAuth.token,
  body: { ...PICKUP, dropoffLat: DEST.lat, dropoffLng: DEST.lng, pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, vehicleType: 'STANDARD', searchRadiusKm: 10 },
});
if (rideRes.status >= 400) throw new Error(`ride request: ${rideRes.status} ${rideRes.text.slice(0, 300)}`);
const ride = rideRes.json.data;
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
const accept = await api(`/api/rides/${ride.id}/accept`, { method: 'PUT', token: driverAuth.token, body: { driverId: driverAuth.id } });
if (accept.status >= 400) throw new Error(`accept: ${accept.status} ${accept.text.slice(0, 300)}`);
let socketless = true;
try {
  await page.waitForSelector('[data-testid=driver-name]', { timeout: 40000 });
} catch {
  socketless = false;
}
expect(socketless, 'network: with the socket unreachable the rider still sees the driver arrive, on the poll');
await noRawError(page, 'network: the socket-less rider screen');
await shot(page, 'network-02-socket-blocked');

// 3. Reloaded in the middle of an accepted ride.
await page.reload({ waitUntil: 'domcontentloaded' });
let resumed = true;
try {
  await page.waitForSelector('[data-testid=driver-name]', { timeout: 40000 });
} catch {
  resumed = false;
}
expect(resumed, 'network: a reload during an accepted ride comes back to the same ride');
expect(await page.locator('[data-testid=cancel-ride]').count() === 1, 'network: the resumed ride is still the live one, with its cancel');
await noRawError(page, 'network: the reloaded ride screen');
await shot(page, 'network-03-reload-mid-ride');

// 4. A slow server: every call takes 900ms, and the screens still work.
await page.route('**/api/**', async (route) => {
  await new Promise((r) => setTimeout(r, 900));
  await route.continue();
});
await page.goto(`${BASE}/trips`, { waitUntil: 'domcontentloaded' });
let slowLoad = true;
try {
  await page.waitForSelector('.ride-card, .empty', { timeout: 45000 });
} catch {
  slowLoad = false;
}
expect(slowLoad, 'network: on a slow connection the trips list still arrives');
expect(await page.locator('[data-testid=history-error]').count() === 0, 'network: a slow connection is not shown as a failure');
await noRawError(page, 'network: the slow trips list');
await page.unroute('**/api/**');

// 5. The poll hangs: the last known screen stays, and the app says it cannot reach the server.
await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('[data-testid=driver-name]', { timeout: 40000 });
await page.route('**/api/rides/*', () => {});
// A poll that hangs while the rest of the app still answers is not a dead connection, so the message
// belongs on the ride, not in the connection banner: the ride is still there, it is just not moving.
let noticed = true;
try {
  await page.waitForSelector('[data-testid=ride-refresh-failed]', { timeout: 25000 });
} catch {
  noticed = false;
}
expect(noticed, 'network: a poll that never answers says so on the ride itself instead of freezing silently');
expect(await page.locator('[data-testid=ride-refresh-retry]').count() === 1, 'network: the ride that stopped updating offers a retry');
expect(await page.locator('[data-testid=offline-banner]').count() === 0, 'network: a stuck ride is not reported as a dead connection while the rest of the app still answers');
expect(await page.locator('[data-testid=driver-name]').count() === 1, 'network: the hung poll keeps the last known ride on screen');
await noRawError(page, 'network: the screen with a hung poll');
await shot(page, 'network-04-poll-hangs');
await page.unroute('**/api/rides/*');
let noticeCleared = true;
try {
  await page.waitForSelector('[data-testid=ride-refresh-failed]', { state: 'detached', timeout: 25000 });
} catch {
  noticeCleared = false;
}
expect(noticeCleared, 'network: the notice clears once the ride updates again');

// 6. The browser itself goes offline.
await context.setOffline(true);
let offlineBanner = true;
try {
  await page.waitForSelector('[data-testid=offline-banner]', { timeout: 20000 });
} catch {
  offlineBanner = false;
}
expect(offlineBanner, 'network: losing the connection shows the banner');
const bannerText = await page.locator('[data-testid=offline-banner]').innerText().catch(() => '');
expect(bannerText.trim().length > 0 && !RAW.test(bannerText), `network: the banner says something a person can read (${bannerText.replace(/\s+/g, ' ').trim()})`);
expect(await page.locator('[data-testid=offline-retry]').count() === 1, 'network: the banner offers a way to reload');
await shot(page, 'network-05-offline');
await context.setOffline(false);
let clearedAfterOnline = true;
try {
  await page.waitForSelector('[data-testid=offline-banner]', { state: 'detached', timeout: 30000 });
} catch {
  clearedAfterOnline = false;
}
expect(clearedAfterOnline, 'network: coming back online clears the banner');

// 7. The ride is still usable after all of that.
await page.unroute('**/ws/notifications/**').catch(() => {});
await page.reload({ waitUntil: 'domcontentloaded' });
let usable = true;
try {
  await page.waitForSelector('[data-testid=driver-name]', { timeout: 40000 });
} catch {
  usable = false;
}
expect(usable, 'network: the ride is still on screen after the connection came back');
await api(`/api/rides/${ride.id}/cancel`, { method: 'PUT', token: riderAuth.token, body: { cancelledBy: 'RIDER', reason: 'network check done' } });

await browser.close();

console.log(`\nnetwork checks: ${passed.length} passed, ${problems.length} failed`);
if (problems.length) {
  console.log(problems.map((p) => '  FAIL ' + p).join('\n'));
  process.exit(1);
}
