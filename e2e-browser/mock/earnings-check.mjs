import http from 'http';
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const DIST = process.env.DIST ?? new URL('../../frontend/dist/frontend/browser', import.meta.url).pathname;
const SHOTS = process.env.SHOTS ?? '/tmp/shots-earnings';
const SCENARIO = process.env.SCENARIO ?? 'many';
const FUTURE_CONTRACT = process.env.FUTURE_CONTRACT === '1';
const SMALL_ONLINE = process.env.SMALL_ONLINE === '1';
const TIPS = process.env.TIPS !== '0';
const API_PORT = Number(process.env.API_PORT ?? 8888);
const WEB_PORT = Number(process.env.WEB_PORT ?? 8090);
const DRIVER_ID = '11111111-2222-3333-4444-555555555555';
const TODAY = (() => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const pick = (type) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return new Date(pick('year'), pick('month') - 1, pick('day'));
})();

mkdirSync(SHOTS, { recursive: true });

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (d, days) => {
  const copy = new Date(d.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
};
const round2 = (n) => Math.round(n * 100) / 100;

const ROUTES = [
  ['شارع الجامع، كفر طحا', 'ميدان شبرا الخيمة', 'Kafr Taha Mosque St', 'Shubra El Kheima Square'],
  ['كورنيش النيل، القاهرة', 'ميدان التحرير', 'Nile Corniche, Cairo', 'Tahrir Square'],
  ['شارع الجيش، شبين القناطر', 'محطة القطار', 'El Geish St, Shebin El Qanater', 'Railway Station'],
  ['مدينة نصر، عباس العقاد', 'سيتي ستارز', 'Nasr City, Abbas El Akkad', 'City Stars'],
  ['المعادي، شارع 9', 'كايرو فيستيفال', 'Maadi, Street 9', 'Cairo Festival City'],
  ['الهرم، فيصل', 'الرماية', 'Haram, Faisal', 'El Remaya'],
  ['بنها، كورنيش', 'شبرا الخيمة', 'Banha Corniche', 'Shubra El Kheima'],
  ['زهراء المعادي', 'المعادي الجديدة', 'Zahraa El Maadi', 'New Maadi'],
];

function buildTrips() {
  const trips = [];
  if (SCENARIO === 'empty') return trips;
  const days = SCENARIO === 'one' ? 1 : SCENARIO === 'empty' ? 0 : 76;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let back = days; back >= 0; back--) {
    const day = shift(TODAY, -back);
    const weekday = day.getDay();
    const perDay = SCENARIO === 'one' ? (back === 0 ? 1 : 0) : weekday === 5 ? 1 + Math.floor(rnd() * 2) : 1 + Math.floor(rnd() * 4);
    for (let i = 0; i < perDay; i++) {
      const route = ROUTES[Math.floor(rnd() * ROUTES.length)];
      const missing = FUTURE_CONTRACT && rnd() > 0.86;
      const distanceKm = missing ? null : round2(2.4 + rnd() * 14);
      const durationMin = missing ? null : Math.round(6 + (distanceKm ?? 5) * 2.3);
      const fare = round2(18 + (distanceKm ?? 6) * 5.6 + (rnd() > 0.82 ? 8 : 0));
      const tip = FUTURE_CONTRACT && TIPS && rnd() > 0.78 ? round2(2 + rnd() * 8) : 0;
      const serviceFee = FUTURE_CONTRACT ? round2(fare * 0.15) : 0;
      const hour = 7 + Math.floor(rnd() * 15);
      const minute = Math.floor(rnd() * 60);
      const startedAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0);
      trips.push({
        id: `trip-${iso(day)}-${i}`,
        pickupLat: round2(30.02 + rnd() * 0.14),
        pickupLng: round2(31.2 + rnd() * 0.16),
        dropoffLat: round2(30.02 + rnd() * 0.14),
        dropoffLng: round2(31.2 + rnd() * 0.16),
        startedAt: startedAt.toISOString(),
        dayKey: iso(day),
        fromLabel: route[0],
        toLabel: route[1],
        fromLabelEn: route[2],
        toLabelEn: route[3],
        distanceKm,
        durationMin,
        fare,
        tip,
        serviceFee,
        net: round2(fare - serviceFee + tip),
        paymentMethod: FUTURE_CONTRACT && rnd() > 0.42 ? 'CASH' : 'CARD',
      });
    }
  }
  return trips;
}

const TRIPS = buildTrips();
if (process.env.NULLTRIP === '1' && TRIPS.length) {
  const last = TRIPS[TRIPS.length - 1];
  last.distanceKm = null;
  last.durationMin = null;
}

function bucket(list) {
  const grossEarnings = round2(list.reduce((sum, t) => sum + t.fare, 0));
  const serviceFee = round2(list.reduce((sum, t) => sum + t.serviceFee, 0));
  const tips = round2(list.reduce((sum, t) => sum + t.tip, 0));
  const netEarnings = round2(list.reduce((sum, t) => sum + t.net, 0));
  const cashCollected = round2(list.filter((t) => t.paymentMethod === 'CASH').reduce((sum, t) => sum + t.fare, 0));
  const cardCollected = round2(grossEarnings - cashCollected);
  return {
    trips: list.length,
    grossEarnings,
    serviceFee,
    netEarnings,
    tips,
    cashCollected,
    cardCollected,
  };
}

function summary(from, to) {
  const inRange = TRIPS.filter((t) => t.dayKey >= from && t.dayKey <= to);
  const base = bucket(inRange);
  const netByDay = new Map();
  for (const trip of inRange) netByDay.set(trip.dayKey, round2((netByDay.get(trip.dayKey) ?? 0) + trip.net));
  const months = new Map();
  for (const trip of TRIPS.filter((t) => t.dayKey >= from && t.dayKey <= to)) {
    const monthKey = trip.dayKey.slice(0, 7);
    if (!months.has(monthKey)) months.set(monthKey, []);
    months.get(monthKey).push(trip);
  }
  const monthList = [...months.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([key, list]) => {
      const days = new Map();
      for (const trip of list) {
        if (!days.has(trip.dayKey)) days.set(trip.dayKey, []);
        days.get(trip.dayKey).push(trip);
      }
      const dayList = [...days.entries()]
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .map(([dayKey, dayTrips]) => {
          const agg = bucket(dayTrips);
          return { key: dayKey, trips: agg.trips, grossEarnings: agg.grossEarnings, netEarnings: round2(netByDay.get(dayKey) ?? agg.netEarnings) };
        });
      const agg = bucket(list);
      return { key, trips: agg.trips, grossEarnings: agg.grossEarnings, netEarnings: agg.netEarnings, days: dayList };
    });
  const onlineMinutes = SMALL_ONLINE ? 4 : inRange.reduce((sum, t) => sum + (t.durationMin ?? 0) + 6, 0);
  const owedToDriver = round2(base.netEarnings - base.cashCollected);
  return {
    period: { from, to },
    currency: 'EGP',
    timeZone: 'Africa/Cairo',
    asOf: new Date().toISOString(),
    nextPayoutAt: shift(TODAY, 6).toISOString(),
    totals: {
      ...base,
      bonuses: 0,
      owedToDriver,
      onlineMinutes,
      cancelledTrips: SCENARIO === 'empty' ? 0 : 2,
      averagePerTrip: inRange.length ? round2(base.grossEarnings / inRange.length) : null,
      _netPerTrip: inRange.length ? round2(base.netEarnings / inRange.length) : null,
      averagePerHour: onlineMinutes > 0 ? round2(base.netEarnings / (onlineMinutes / 60)) : null,
      currency: 'EGP',
    },
    months: monthList,
  };
}

const ok = (data) => ({ success: true, message: 'ok', data });

const api = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, 'http://x');
  const send = (obj, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  if (url.pathname === '/api/earnings/summary') {
    const from = url.searchParams.get('from') ?? iso(new Date(TODAY.getFullYear(), TODAY.getMonth(), 1));
    const to = url.searchParams.get('to') ?? iso(TODAY);
    return send(ok(summary(from, to)));
  }
  if (url.pathname === '/api/earnings/trips') {
    const from = url.searchParams.get('from') ?? iso(new Date(TODAY.getFullYear(), TODAY.getMonth(), 1));
    const to = url.searchParams.get('to') ?? iso(TODAY);
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = 12;
    const list = TRIPS.filter((t) => t.dayKey >= from && t.dayKey <= to).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    const slice = list.slice(page * size, page * size + size).map((t) => ({
      id: t.id,
      startedAt: t.startedAt,
      fromLabel: t.fromLabel,
      toLabel: t.toLabel,
      distanceKm: t.distanceKm,
      durationMin: t.durationMin,
      fare: t.fare,
      tip: t.tip,
      serviceFee: t.serviceFee,
      net: t.net,
      paymentMethod: t.paymentMethod,
      currency: 'EGP',
      pickupLat: t.pickupLat,
      pickupLng: t.pickupLng,
      dropoffLat: t.dropoffLat,
      dropoffLng: t.dropoffLng,
    }));
    return send(ok({ items: slice, page, size, total: list.length, currency: 'EGP' }));
  }
  if (url.pathname === '/api/maps/reverse') {
    const lang = url.searchParams.get('lang') === 'ar' ? 'ar' : 'en';
    const lat = Number(url.searchParams.get('lat') ?? 0).toFixed(3);
    const lng = Number(url.searchParams.get('lng') ?? 0).toFixed(3);
    const name = lang === 'ar' ? `شارع ${lat}، ${lng}` : `Street ${lat}, ${lng}`;
    return send({ success: true, message: 'ok', data: { results: [{ name, displayName: name }] } });
  }
  if (url.pathname === '/api/auth/profile/me') {
    return send(ok({ id: DRIVER_ID, name: 'Mohamed Hany', email: 'driver@ryde.test', phone: '+201000000002', rating: 4.9, role: 'DRIVER', avatarUrl: null, createdAt: '2026-01-04T10:00:00Z' }));
  }
  if (url.pathname === '/api/notifications/me') {
    return send(ok({ content: [], totalElements: 0, number: 0, size: 20 }));
  }
  if (url.pathname === '/api/notifications/me/unread-count') return send(ok(0));
  if (url.pathname === '/api/notifications/me/read-all') return send(ok(0));
  send({ success: false, message: 'mock: unhandled ' + url.pathname }, 404);
});

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const web = http.createServer((req, res) => {
  let file = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

api.on('error', (e) => {
  console.error('api port ' + API_PORT + ': ' + e.message);
  process.exit(1);
});
web.on('error', (e) => {
  console.error('web port ' + WEB_PORT + ': ' + e.message);
  process.exit(1);
});
await new Promise((resolve) => api.listen(API_PORT, resolve));
await new Promise((resolve) => web.listen(WEB_PORT, resolve));

const token = (role) =>
  'x.' + Buffer.from(JSON.stringify({ sub: 'driver@ryde.test', userId: DRIVER_ID, role, exp: 9999999999 })).toString('base64url') + '.y';

const problems = [];
const passes = [];
const expect = (cond, message) => {
  if (cond) {
    passes.push(message);
    console.log('PASS ' + message);
  } else {
    problems.push(message);
    console.log('FAIL ' + message);
  }
  return cond;
};

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

async function open({ width, height, lang, theme }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await context.addInitScript(
    ([t, l, th]) => {
      localStorage.setItem('rh.access_token', t);
      localStorage.setItem('rh.refresh_token', t);
      localStorage.setItem('rh.lang', l);
      localStorage.setItem('rh.theme', th);
    },
    [token('DRIVER'), lang, theme],
  );
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/websocket|sockjs|ERR_|Failed to load resource|\/ws\/notifications|CORS policy|Permissions policy/i.test(m.text())) problems.push('console: ' + m.text().slice(0, 160));
  });
  await page.goto(`http://localhost:${WEB_PORT}/earnings`, { waitUntil: 'networkidle' });
  try {
    await page.waitForSelector('[data-testid=earnings-hero], [data-testid=earnings-empty]', { timeout: 15000 });
  } catch (e) {
    console.log('BODY:', (await page.locator('body').innerText()).slice(0, 400));
    throw e;
  }
  await page.waitForTimeout(350);
  return { context, page };
}

const shot = async (page, name) => {
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  console.log('shot ' + name);
};

const text = (page, sel) => page.locator(sel).first().innerText().catch(() => '');

const views = [
  { tag: 'desktop-en-light', width: 1280, height: 1500, lang: 'en', theme: 'light' },
  { tag: 'desktop-en-dark', width: 1280, height: 1500, lang: 'en', theme: 'dark' },
  { tag: 'desktop-ar-light', width: 1280, height: 1500, lang: 'ar', theme: 'light' },
  { tag: 'desktop-ar-dark', width: 1280, height: 1500, lang: 'ar', theme: 'dark' },
  { tag: 'phone-en-light', width: 390, height: 1300, lang: 'en', theme: 'light' },
  { tag: 'phone-ar-dark', width: 390, height: 1300, lang: 'ar', theme: 'dark' },
  { tag: 'phone-ar-light', width: 390, height: 1300, lang: 'ar', theme: 'light' },
  { tag: 'phone-en-dark', width: 390, height: 1300, lang: 'en', theme: 'dark' },
];

for (const view of views) {
  const { context, page } = await open(view);
  await shot(page, `${SCENARIO}-${view.tag}`);
  if (SCENARIO === 'empty') {
    expect((await page.locator('[data-testid=earnings-empty]').count()) === 1, `${view.tag}: first-time empty state renders`);
    await context.close();
    continue;
  }
  if (view.tag === 'desktop-en-light' || view.tag === 'phone-en-light' || view.tag === 'desktop-ar-light') {
    const hero = await text(page, '[data-testid=earnings-net]');
    expect(/[\d]/.test(hero), `${view.tag}: net earnings renders a number (${hero.replace(/\s+/g, ' ')})`);
    const bodyText = await text(page, '.page');
    expect(!/\bnull\b|NaN|undefined/.test(bodyText), `${view.tag}: no null, NaN or undefined rendered`);
    if (!FUTURE_CONTRACT) {
      expect(!/\bCash\b|كاش/.test(bodyText), `${view.tag}: no cash figure or cash chip, because the API has no cash payments`);
      expect(!/\bService fee\b|عمولة التطبيق/.test(bodyText), `${view.tag}: no service fee row while the platform takes no commission`);
    }
    const hourlyText = (await text(page, '[data-testid=earnings-avg-hour]')).trim();
    if (SMALL_ONLINE) {
      expect(hourlyText === '—', `${view.tag}: average per hour is a dash under the online floor (${hourlyText})`);
    } else {
      expect(/[0-9]/.test(hourlyText), `${view.tag}: average per hour is a real figure above the online floor (${hourlyText})`);
    }
    const tripsText = await text(page, '[data-testid=earnings-trips]');
    if (SCENARIO === 'one') {
      expect(/1 (trip|رحلة)/.test(tripsText) && !/1 trips/.test(tripsText), `${view.tag}: singular trip count reads correctly (${tripsText})`);
    }
    if (SCENARIO === 'many') {
      expect(/\d+/.test(tripsText), `${view.tag}: trip count renders (${tripsText})`);
      expect(!/\b1 trips\b/.test(tripsText), `${view.tag}: never "1 trips"`);
    }
    if (view.lang === 'ar') {
      const dir = await page.evaluate(() => document.documentElement.getAttribute('dir'));
      expect(dir === 'rtl', `${view.tag}: page is RTL`);
      const arabic = /[\u0600-\u06FF]/.test(await text(page, '.page'));
      expect(arabic, `${view.tag}: Arabic copy is rendered`);
      const appDigits = [
        await text(page, '[data-testid=earnings-range]'),
        await text(page, '[data-testid=earnings-net]'),
        await text(page, '.m-label'),
        await text(page, '.d-label'),
        await text(page, '.col-label'),
      ].join(' ');
      expect(!/[\u0660-\u0669]/.test(appDigits), `${view.tag}: app-rendered dates and numbers use Latin digits (${appDigits.slice(0, 60)})`);
      await page
        .waitForFunction(
          () => {
            const el = document.querySelector('[data-testid=trip-from]');
            return !!el && (el.textContent ?? '').trim().length > 0;
          },
          null,
          { timeout: 8000 },
        )
        .catch(() => {});
      const fromLabel = await text(page, '[data-testid=trip-from]');
      if (!fromLabel.length) {
        const count = await page.locator('.trip').count();
        const sample = await page.locator('.trip').first().innerText().catch(() => 'none');
        console.log('DEBUG', view.tag, 'rows', count, 'sample', sample.replace(/\s+/g, ' ').slice(0, 120));
      }
      expect(fromLabel.length > 0, `${view.tag}: the trip route has a label`);
      const toLabel = await text(page, '[data-testid=trip-to]');
      expect(toLabel.length > 0 && toLabel !== fromLabel, `${view.tag}: pickup and dropoff are labelled separately (${fromLabel.slice(0, 24)} vs ${toLabel.slice(0, 24)})`);
      if (view.lang === 'ar') {
        expect(!/[A-Za-z]/.test(fromLabel), `${view.tag}: the route label is Arabic in the Arabic interface (${fromLabel.slice(0, 40)})`);
      } else {
        expect(!/[\u0600-\u06FF]/.test(fromLabel), `${view.tag}: the route label is English in the English interface (${fromLabel.slice(0, 40)})`);
      }
    }
    const bars = await page.locator('.col').count();
    expect(bars > 0, `${view.tag}: chart draws ${bars} day columns`);
  }
  await context.close();
}

if (SCENARIO !== 'empty') {
  const { context, page } = await open({ width: 1280, height: 1500, lang: 'en', theme: 'light' });
  const firstDay = await page.locator('[data-testid=earnings-months] .day').first();
  const dayKey = await firstDay.getAttribute('data-day');
  const dayTrips = TRIPS.filter((t) => t.dayKey === dayKey).length;
  await firstDay.click();
  await page.waitForTimeout(500);
  const rows = await page.locator('.trip').count();
  if (process.env.NULLTRIP === '1') {
    const withDistance = await page.locator('[data-testid=trip-distance]').count();
    const withDuration = await page.locator('[data-testid=trip-duration]').count();
    expect(withDistance < rows, `a trip with no recorded distance prints no distance line (${withDistance} of ${rows} rows)`);
    expect(withDuration < rows, `a trip with no recorded duration prints no duration line (${withDuration} of ${rows} rows)`);
  }
  expect(rows === Math.min(dayTrips, 12), `day filter shows that day's trips (${rows} of ${dayTrips})`);
  expect((await page.locator(`.col[data-day="${dayKey}"]`).getAttribute('class')).includes('on'), 'selected day is highlighted in the chart');
  await shot(page, `${SCENARIO}-desktop-en-light-day-selected`);
  await page.locator('.clear').first().click();
  await page.waitForTimeout(400);

  const monthCount = await page.locator('.month').count();
  expect(monthCount >= 1, `month sections render (${monthCount})`);
  const openBefore = await page.locator('.month.open').count();
  expect(openBefore === 1, 'exactly one month is open by default');
  if (monthCount >= 2) {
    await page.locator('.month-head').nth(1).click();
    await page.waitForTimeout(300);
    const openAfter = await page.locator('.month.open').count();
    expect(openAfter === 2, 'a second month opens when tapped');
  }
  await shot(page, `${SCENARIO}-desktop-en-light-months`);

  await page.locator('[data-period=today]').click();
  await page.waitForTimeout(500);
  const todayBars = await page.locator('.col').count();
  expect(todayBars === 1, `today period shows one day column (${todayBars})`);
  await shot(page, `${SCENARIO}-desktop-en-light-today`);

  await page.locator('[data-period=custom]').click();
  await page.waitForTimeout(300);
  expect((await page.locator('[data-testid=custom-range]').count()) === 1, 'custom range inputs appear');
  await page.fill('[data-testid=range-from]', '2026-12-20');
  await page.fill('[data-testid=range-to]', '2026-12-10');
  await page.waitForTimeout(300);
  expect((await text(page, '.range-error')).length > 0, 'an invalid custom range explains itself');
  await shot(page, `${SCENARIO}-desktop-en-light-custom-invalid`);
  await context.close();
}


// A merge that silently drops assertions leaves a suite that still says "0 problems" while
// checking less, which is how three checks vanished from this file once already. The floor is the
// number of checks the trunk runs for each scenario; raise it when you add assertions, and never
// lower it to make a merge pass.
const MIN_CHECKS_BY_SCENARIO = { many: 37, one: 34, empty: 8 };
const MIN_CHECKS = MIN_CHECKS_BY_SCENARIO[SCENARIO] ?? 0;
const ran = passes.length + problems.length;
if (ran < MIN_CHECKS) {
  problems.push(`the suite ran ${ran} checks for scenario ${SCENARIO} but the trunk runs ${MIN_CHECKS} - assertions were lost in a merge`);
}
console.log(`\n${passes.length} passed, ${problems.length} problems (${ran} checks, floor ${MIN_CHECKS})`);
for (const p of problems) console.log('  ! ' + p);
await browser.close();
api.close();
web.close();
process.exit(problems.length ? 1 : 0);
