import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { state } from './mock/server.mjs';

const API = process.env.API_URL ?? 'http://localhost:8888';
const WEB = process.env.WEB_URL ?? 'http://localhost:8090';
const OUT = process.env.SHOTS_DIR ?? 'shots-rider-sheet';
const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';
const TS = Date.now();

mkdirSync(OUT, { recursive: true });

const problems = [];
const passed = [];
const expect = (cond, label) => {
  if (cond) {
    passed.push(label);
    console.log('PASS ' + label);
  } else {
    problems.push(label);
    console.log('FAIL ' + label);
  }
};

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json).slice(0, 200)}`);
  return json.data;
}

async function signUp(name, email, phone, role) {
  await call('POST', '/api/auth/register', { name, email, phone, role, password: 'Password123!' });
  await call('POST', '/api/auth/verify-email', { email });
  const auth = await call('POST', '/api/auth/login', { email, password: 'Password123!' });
  return auth.accessToken;
}

const decode = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());

async function reversePlace(lat, lng, lang) {
  const res = await fetch(`${API}/api/maps/reverse?lat=${lat}&lng=${lng}&lang=${lang}`);
  const json = await res.json().catch(() => null);
  return json?.results?.[0] ?? null;
}

function metres(a, b) {
  const r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
}

async function samePlace(label, lat, lng) {
  const en = await reversePlace(lat, lng, 'en');
  const ar = await reversePlace(lat, lng, 'ar');
  if (!en || !ar) {
    expect(false, `${label}: the geocoder answered in both languages`);
    return;
  }
  const gap = metres(en, ar);
  expect(gap < 500, `${label}: English and Arabic name the same place (${Math.round(gap)} m apart)`);
}

async function main() {
  const riderToken = await signUp('Rider Demo', `rider_${TS}@demo.test`, '+201000000001', 'RIDER');
  const driverToken = await signUp('Ahmed Hassan', `driver_${TS}@demo.test`, '+201000000002', 'DRIVER');
  const driverId = decode(driverToken).userId;

  await call('POST', '/api/drivers', { licenseNumber: 'DL-' + TS }, driverToken);
  await call('POST', '/api/vehicles', { plateNumber: 'SNP 4821', vehicleType: 'STANDARD', make: 'Toyota', model: 'Corolla', color: 'White', year: 2021 }, driverToken);
  await call('PUT', '/api/drivers/me/online', {}, driverToken);

  const ride = await call('POST', '/api/rides/request', {
    pickupLat: 30.0551, pickupLng: 31.2402,
    dropoffLat: 30.0412, dropoffLng: 31.2318,
    vehicleType: 'STANDARD', distanceKm: 8.4, estimatedFare: 55,
  }, riderToken);
  await call('PUT', `/api/rides/${ride.id}/accept`, { driverId }, driverToken);

  await samePlace('pickup', 30.0551, 31.2402);
  await samePlace('destination', 30.0412, 31.2318);

  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

  const shoot = async (name, { lang, theme, viewport }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
    await context.addInitScript(({ token, lang, theme }) => {
      localStorage.setItem('rh.access_token', token);
      localStorage.setItem('rh.refresh_token', token);
      localStorage.setItem('rh.lang', lang);
      localStorage.setItem('rh.theme', theme);
    }, { token: riderToken, lang, theme });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(WEB + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=trip-sheet]', { timeout: 30000 });
    await page.waitForSelector('[data-testid=driver-name]', { timeout: 30000 });
    await page.waitForTimeout(5000);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    expect(errors.length === 0, `${name}: no page errors ${errors.join(' | ')}`);
    return page;
  };

  const plates = {};
  const desktop = { width: 1440, height: 900 };
  const phone = { width: 390, height: 844 };

  for (const lang of ['en', 'ar']) {
    for (const theme of ['light', 'dark']) {
      for (const [label, viewport] of [['desktop', desktop], ['phone', phone]]) {
        const page = await shoot(`before-${lang}-${theme}-${label}`, { lang, theme, viewport });
        const status = (await page.textContent('[data-testid=trip-status]')) ?? '';
        const name = (await page.textContent('[data-testid=driver-name]')) ?? '';
        const plate = (await page.textContent('[data-testid=driver-plate]')) ?? '';
        const car = (await page.textContent('[data-testid=driver-car]')) ?? '';
        const rating = (await page.textContent('[data-testid=driver-rating]')) ?? '';
        const trips = (await page.textContent('[data-testid=driver-trips]')) ?? '';
        const call = (await page.getAttribute('[data-testid=call-driver]', 'href')) ?? '';
        const dest = (await page.textContent('[data-testid=trip-dropoff]')) ?? '';
        const from = (await page.textContent('[data-testid=trip-pickup]')) ?? '';
        const arabic = /[\u0600-\u06FF]/;
        if (lang === 'en') {
          expect(!arabic.test(from) && !arabic.test(dest), `${label}/en/${theme}: both addresses are Latin ("${from.trim()}" / "${dest.trim()}")`);
        } else {
          expect(arabic.test(from) && arabic.test(dest), `${label}/ar/${theme}: both addresses are Arabic ("${from.trim()}" / "${dest.trim()}")`);
        }
        const eta = (await page.textContent('[data-testid=trip-eta]').catch(() => '')) ?? '';
        expect(status.trim().length > 0, `${label}/${lang}/${theme}: status line "${status.trim()}"`);
        expect(name.trim() === 'Ahmed Hassan', `${label}/${lang}/${theme}: driver name "${name.trim()}"`);
        expect(plate.includes('SNP 4821'), `${label}/${lang}/${theme}: plate "${plate.trim()}"`);
        plates[lang] = plate.trim();
        expect(/Toyota/.test(car) && /Corolla/.test(car), `${label}/${lang}/${theme}: car "${car.trim()}"`);
        expect(/4\.9/.test(rating), `${label}/${lang}/${theme}: rating "${rating.trim()}"`);
        expect(/\d/.test(trips), `${label}/${lang}/${theme}: trips "${trips.trim()}"`);
        expect(/^tel:\+201000000002$/.test(call), `${label}/${lang}/${theme}: call href "${call}"`);
        expect(dest.trim().length > 0, `${label}/${lang}/${theme}: destination "${dest.trim()}"`);
        expect(eta.trim().length > 0, `${label}/${lang}/${theme}: eta "${eta.trim()}"`);
        if (lang === 'en' && theme === 'light' && label === 'phone') {
          await page.click('[data-testid=message-driver]');
          await page.waitForSelector('[data-testid=quick-messages]', { timeout: 10000 });
          const sms = (await page.getAttribute('[data-testid=open-sms]', 'href')) ?? '';
          expect(/^sms:\+201000000002$/.test(sms), `phone/light: sms href "${sms}"`);
          const wa = (await page.getAttribute('[data-testid=open-whatsapp]', 'href')) ?? '';
          expect(wa === 'https://wa.me/201000000002', `phone/light: whatsapp href "${wa}"`);
          await page.screenshot({ path: `${OUT}/before-en-light-phone-messages.png` });
        }
        await page.context().close();
      }
    }
  }

  expect(plates.en === plates.ar, `both languages read the plate the same way ("${plates.en}" / "${plates.ar}")`);

  state.noAvatar = true;
  const initialsPage = await shoot('before-en-dark-phone-initials', { lang: 'en', theme: 'dark', viewport: phone });
  expect((await initialsPage.locator('[data-testid=driver-photo] img').count()) === 0, 'no photo: falls back to the driver initial');
  expect(((await initialsPage.textContent('[data-testid=driver-photo]')) ?? '').trim() === 'A', 'no photo: initial letter shown');
  await initialsPage.context().close();
  state.noAvatar = false;

  await call('PUT', `/api/rides/${ride.id}/start`, {}, driverToken);

  for (const lang of ['en', 'ar']) {
    for (const theme of ['light', 'dark']) {
      for (const [label, viewport] of [['desktop', desktop], ['phone', phone]]) {
        const page = await shoot(`during-${lang}-${theme}-${label}`, { lang, theme, viewport });
        const status = (await page.textContent('[data-testid=trip-status]')) ?? '';
        const cancel = await page.locator('[data-testid=cancel-ride]').count();
        expect(status.trim().length > 0 && status.trim() !== 'Driver on the way', `${label}/${lang}/${theme}: in-trip status "${status.trim()}"`);
        expect(cancel === 0, `${label}/${lang}/${theme}: no cancel once the trip has started, the backend refuses it`);
        const call = (await page.getAttribute('[data-testid=call-driver]', 'href')) ?? '';
        expect(/^tel:/.test(call), `${label}/${lang}/${theme}: still reachable during the trip`);
        await page.context().close();
      }
    }
  }

  await browser.close();
  console.log(`\n${passed.length} passed, ${problems.length} failed`);
  if (problems.length) {
    console.log(problems.map((p) => ' - ' + p).join('\n'));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
