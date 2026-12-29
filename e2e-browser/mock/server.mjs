// Stand-in backend for local UI checks only (the real stack runs in CI). Search/reverse go to real Photon.
import http from 'http';
import fs from 'fs';
import path from 'path';

const DIST = process.env.DIST ?? new URL('../../frontend/dist/frontend/browser', import.meta.url).pathname;
const users = new Map();
const drivers = new Map();
const notifs = new Map();
const rides = new Map();
const payments = new Map();
let seq = 1;
const id = () => 'id-' + seq++;
const jwt = (u) => 'x.' + Buffer.from(JSON.stringify({ sub: u.id, userId: u.id, role: u.role, exp: 9999999999 })).toString('base64url') + '.y';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const ok = (data) => ({ success: true, message: 'ok', data });
const AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f7cff"/><stop offset="1" stop-color="#22d3a7"/></linearGradient></defs><rect width="96" height="96" fill="url(#bg)"/><circle cx="48" cy="38" r="18" fill="#f0c39a"/><path d="M30 34a18 18 0 0 1 36 0c0 4-2 6-4 6 1-8-6-12-14-12s-15 4-14 12c-2 0-4-2-4-6Z" fill="#2b2b2b"/><path d="M14 96c0-16 15-26 34-26s34 10 34 26Z" fill="#1f2937"/><circle cx="41" cy="38" r="2.4" fill="#2b2b2b"/><circle cx="55" cy="38" r="2.4" fill="#2b2b2b"/><path d="M42 47c2 2 10 2 12 0" stroke="#2b2b2b" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
const delayMs = Number(process.env.SEARCH_DELAY ?? 0);
const pickSig = (b) => `${Number(b.pickupLat).toFixed(4)},${Number(b.dropoffLat).toFixed(4)}`;
export const state = { searchFail: false, alts: false, routeCalls: [], noAvatar: false };

function authUser(req) {
  const t = (req.headers.authorization ?? '').replace('Bearer ', '');
  try { return users.get(JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).sub); } catch { return null; }
}
const body = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });

async function photon(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'ridehailing-system/1.0 (portfolio project)' } });
  return r.json();
}
function toPlaces(root) {
  return (root.features ?? []).map((f) => {
    const p = f.properties ?? {}; const name = p.name ?? p.street ?? '';
    const parts = [name]; for (const k of ['street', 'district', 'city', 'state', 'country']) if (p[k] && !parts.includes(p[k])) parts.push(p[k]);
    return { name, displayName: parts.join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
  }).filter((x) => x.name);
}

const api = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  const send = (obj, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const b = ['POST', 'PUT'].includes(req.method) ? await body(req) : {};
  const me = authUser(req);
  try {
    if (p === '/api/auth/register') {
      const user = { id: id(), name: b.name, email: b.email, phone: b.phone, role: b.role, password: b.password, verified: false, rating: 5, avatarUrl: null, createdAt: new Date().toISOString() };
      users.set(user.id, user); return send(ok(null));
    }
    if (p === '/api/auth/verify-email') { for (const x of users.values()) if (x.email === b.email) x.verified = true; return send(ok(null)); }
    if (p === '/api/auth/login') {
      const x = [...users.values()].find((q) => q.email === b.email && q.password === b.password);
      if (!x) return send({ success: false, message: 'Bad credentials' }, 401);
      return send(ok({ accessToken: jwt(x), refreshToken: jwt(x) }));
    }
    if (p === '/api/auth/profile/me') return send(ok(me));
    const avatarMatch = p.match(/^\/api\/auth\/profile\/avatar\/([^/]+)$/);
    if (avatarMatch) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      return res.end(AVATAR_SVG);
    }
    if (p === '/api/maps/search') {
      if (state.searchFail) return send({ message: 'down' }, 503);
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      const lat = u.searchParams.get('lat'); const lng = u.searchParams.get('lng');
      if (process.env.DEST_LAT) return send({ results: [{ name: process.env.DEST_NAME ?? 'Test drop-off', displayName: process.env.DEST_DISPLAY ?? 'Test drop-off, Kafr Taha', lat: Number(process.env.DEST_LAT), lng: Number(process.env.DEST_LNG) }] });
      const root = await photon(`https://photon.komoot.io/api/?limit=6&q=${encodeURIComponent(u.searchParams.get('q'))}${lat ? `&lat=${lat}&lon=${lng}` : ''}`);
      return send({ results: toPlaces(root) });
    }
    if (p === '/api/maps/reverse') {
      if (process.env.REVERSE_DELAY) await new Promise((r) => setTimeout(r, Number(process.env.REVERSE_DELAY)));
      const lang = (u.searchParams.get('lang') ?? '').toLowerCase();
      const langParam = ['en', 'de', 'fr', 'it'].includes(lang) ? `&lang=${lang}` : '';
      // the map service asks Nominatim for a localized reverse, because Photon leaves administrative
      // names (city, country) in the local script; the stand-in backend mirrors that
      const accept = lang || 'en,ar';
      const nom = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${u.searchParams.get('lat')}&lon=${u.searchParams.get('lng')}&zoom=14&addressdetails=0&accept-language=${accept}`, {
        headers: { 'User-Agent': 'ridehailing-system/1.0 (portfolio project)' },
      }).then((r) => r.json()).catch(() => null);
      if (nom && nom.display_name) {
        return send({ results: [{ name: nom.name || nom.display_name.split(',')[0].trim(), displayName: nom.display_name, lat: Number(nom.lat), lng: Number(nom.lon) }] });
      }
      const root = await photon(`https://photon.komoot.io/reverse?lat=${u.searchParams.get('lat')}&lon=${u.searchParams.get('lng')}&limit=1${langParam}`);
      return send({ results: toPlaces(root) });
    }
    if (p === '/api/maps/route' && process.env.OSRM_LOCAL) {
      state.routeCalls.push({ idx: b.routeIndex ?? null });
      const r = await (await fetch(`${process.env.OSRM_LOCAL}/route/v1/driving/${b.pickupLng},${b.pickupLat};${b.dropoffLng},${b.dropoffLat}?overview=full&geometries=geojson&alternatives=3`)).json();
      const routes = r.routes.slice(0, 3).map((x) => ({ distanceKm: x.distance / 1000, durationMinutes: x.duration / 60, geometry: x.geometry.coordinates }));
      const sel = b.routeIndex >= 0 && b.routeIndex < routes.length ? b.routeIndex : 0;
      state.routeCalls[state.routeCalls.length - 1].all = routes.map((x) => `${x.geometry.length}:${x.distanceKm.toFixed(3)}:${pickSig(b)}`);
      state.routeCalls[state.routeCalls.length - 1].sig = `${routes[sel].geometry.length}:${routes[sel].distanceKm.toFixed(3)}:${pickSig(b)}`;
      return send({ route: routes[sel], routes, selectedIndex: sel });
    }
    if (p === '/api/maps/route') {
      const km = Math.hypot(b.pickupLat - b.dropoffLat, b.pickupLng - b.dropoffLng) * 111;
      state.routeCalls.push({ idx: b.routeIndex ?? null });
      const first = { distanceKm: km, durationMinutes: km * 2.5, geometry: [[b.pickupLng, b.pickupLat], [b.dropoffLng, b.dropoffLat]] };
      if (!state.alts) return send({ route: first });
      const mid = [(b.pickupLng + b.dropoffLng) / 2 + 0.01, (b.pickupLat + b.dropoffLat) / 2];
      const second = { distanceKm: km * 1.6, durationMinutes: km * 2.2, geometry: [[b.pickupLng, b.pickupLat], mid, [b.dropoffLng, b.dropoffLat]] };
      const routes = [first, second];
      const sel = b.routeIndex >= 0 && b.routeIndex < 2 ? b.routeIndex : 0;
      return send({ route: routes[sel], routes, selectedIndex: sel });
    }
    if (p === '/api/pricing/estimate') {
      const km = b.distanceKm ?? 5; const mult = { MOTO: 0.7, STANDARD: 1, COMFORT: 1.3, XL: 1.6, PREMIUM: 2 }[b.vehicleType] ?? 1;
      return send(ok({ estimatedMinFare: Math.round(20 + km * 6 * mult), estimatedMaxFare: Math.round(30 + km * 8 * mult), surgeMultiplier: 1, currency: 'EGP', vehicleType: b.vehicleType, distanceKm: km, durationMinutes: 10, promoCode: null, discountAmount: null }));
    }
    if (p === '/api/drivers' && req.method === 'POST') { drivers.set(me.id, { id: me.id, status: 'OFFLINE', vehicle: b.vehicle ?? null, avatar: true }); return send(ok(drivers.get(me.id)), 201); }
    if (p === '/api/vehicles' && req.method === 'POST') { drivers.get(me.id).vehicle = b; return send(ok(b)); }
    if (p === '/api/vehicles/me' && req.method === 'PUT') { Object.assign(drivers.get(me.id).vehicle, b); return send(ok(drivers.get(me.id).vehicle)); }
    if (p === '/api/drivers/me') return drivers.has(me.id) ? send(ok(drivers.get(me.id))) : send({ success: false, message: 'none' }, 404);
    if (p === '/api/drivers/me/online') { const d = drivers.get(me.id); if (!d.vehicle) return send({ success: false, message: 'Add your vehicle before going online' }, 409); d.status = 'ONLINE'; return send(ok(null)); }
    if (p === '/api/drivers/me/offline') { drivers.get(me.id).status = 'OFFLINE'; return send(ok(null)); }
    if (p.startsWith('/api/location')) return send(ok({ lat: 30.0508, lng: 31.2404 }));
    if (p === '/api/payments/earnings/me/daily') { const l = [...payments.values()].filter((x) => x.driverId === me.id && x.status === 'SUCCEEDED'); return send(ok(l.length ? [{ driverId: me.id, earningDate: new Date().toISOString().slice(0, 10), totalAmount: l.reduce((t, x) => t + x.amount, 0), rideCount: l.length, currency: 'EGP' }] : [])); }
    if (p === '/api/payments/driver/me') return send(ok({ content: [...payments.values()].filter((x) => x.driverId === me.id && x.status === 'SUCCEEDED') }));
    if (p === '/api/notifications/me') return send(ok({ content: notifs.get(me.id) ?? [], totalElements: (notifs.get(me.id) ?? []).length, number: 0, size: 20 }));
    if (p === '/api/notifications/me/unread-count') return send(ok((notifs.get(me.id) ?? []).filter((n) => !n.read).length));
    if (p === '/api/notifications/me/read-all') { (notifs.get(me.id) ?? []).forEach((n) => { n.read = true; }); return send(ok(0)); }
    if (p === '/api/rides/request') {
      if (!/^(MOTO|STANDARD|COMFORT|XL|PREMIUM)$/i.test(b.vehicleType ?? 'STANDARD')) return send({ success: false, message: 'Vehicle type must be MOTO, STANDARD, COMFORT, XL or PREMIUM' }, 400);
      if (![...drivers.values()].some((d) => d.status === 'ONLINE' && d.vehicle?.vehicleType === b.vehicleType)) return send({ success: false, message: 'No available ' + b.vehicleType + ' drivers found in your area.' }, 503);
      const r = { id: id(), riderId: me.id, driverId: null, status: 'REQUESTED', vehicleType: b.vehicleType, pickupLat: b.pickupLat, pickupLng: b.pickupLng, dropoffLat: b.dropoffLat, dropoffLng: b.dropoffLng, pickupAddress: b.pickupAddress ?? null, dropoffAddress: b.dropoffAddress ?? null, pickupAddressLanguage: b.pickupAddressLanguage ?? null, dropoffAddressLanguage: b.dropoffAddressLanguage ?? null, tripDurationMinutes: b.tripDurationMinutes ?? null, requestedAt: new Date().toISOString(), acceptedAt: null, startedAt: null, completedAt: null, fare: null, proposedFare: b.proposedFare ?? null, estimatedFare: b.estimatedFare ?? null, distanceKm: b.distanceKm ?? null, declinedBy: [], routeIndex: b.routeIndex ?? null, negotiatedAmount: null, cancellation: null };
      rides.set(r.id, r); return send(ok(r), 201);
    }
    if (p === '/api/rides/rider/history') return send(ok([...rides.values()].filter((r) => r.riderId === me.id)));
    let m;
    if ((m = p.match(/^\/api\/rides\/driver\/([^/]+)\/(history|pending)$/))) {
      const list = [...rides.values()];
      const myType = drivers.get(m[1])?.vehicle?.vehicleType;
      if (m[2] === 'pending') {
        const riderInfo = (riderId) => {
          const u = users.get(riderId) ?? {};
          const trips = [...rides.values()].filter((r) => r.riderId === riderId && r.status === 'COMPLETED').length;
          return { riderName: u.name ?? null, riderRating: u.rating ?? null, riderTrips: trips };
        };
        const offers = list
          .filter((r) => r.status === 'REQUESTED' && r.vehicleType === myType && !(r.declinedBy ?? []).includes(m[1]))
          .map((r) => ({ ...r, ...riderInfo(r.riderId), offerExpiresAt: new Date(new Date(r.requestedAt).getTime() + Number(process.env.OFFER_TTL_MIN ?? 5) * 60000).toISOString() }));
        return send(ok(offers));
      }
      return send(ok(list.filter((r) => r.driverId === m[1])));
    }
    if ((m = p.match(/^\/api\/rides\/([^/]+)\/decline$/))) {
      const r = rides.get(m[1]); if (!r) return send({ success: false, message: 'not found' }, 404);
      r.declinedBy.push(me.id); return send(ok('DECLINED'));
    }
    if ((m = p.match(/^\/api\/rides\/([^/]+)\/(accept|start|complete|cancel)$/))) {
      const r = rides.get(m[1]);
      if (m[2] === 'accept') { r.status = 'ACCEPTED'; r.driverId = b.driverId; r.acceptedAt = new Date().toISOString(); }
      if (m[2] === 'start') { r.status = 'IN_PROGRESS'; r.startedAt = new Date().toISOString(); }
      if (m[2] === 'complete') {
        r.status = 'COMPLETED'; r.completedAt = new Date().toISOString(); r.fare = { baseFare: 20, distanceKm: 5, surgeMultiplier: 1, totalAmount: 55, currency: 'EGP' };
        payments.set(r.id, { id: 'pay-' + r.id, rideId: r.id, driverId: r.driverId, amount: 55, currency: 'EGP', status: 'PENDING', createdAt: new Date().toISOString() });
      }
      if (m[2] === 'cancel') { r.status = 'CANCELLED'; r.cancellation = { reason: b.reason ?? '', cancelledBy: 'RIDER', cancelledAt: new Date().toISOString(), cancellationFee: 0 }; }
      return send(ok(r));
    }
    if ((m = p.match(/^\/api\/rides\/([^/]+)\/driver$/))) {
      const r = rides.get(m[1]);
      if (!r) return send({ success: false, message: 'Ride not found' }, 404);
      if (!r.driverId) return send({ success: false, message: 'No driver has accepted this ride yet' }, 409);
      const u = users.get(r.driverId) ?? {};
      const d = drivers.get(r.driverId) ?? {};
      const v = d.vehicle ?? {};
      const contactable = r.status === 'ACCEPTED' || r.status === 'IN_PROGRESS';
      return send(ok({
        driverId: r.driverId,
        name: u.name ?? null,
        phone: contactable ? (u.phone ?? null) : null,
        hasAvatar: !!d.avatar && !state.noAvatar,
        rating: d.rating ?? 4.9,
        totalRatings: d.totalRatings ?? 132,
        totalRides: d.totalRides ?? 132,
        vehicleType: v.vehicleType ?? r.vehicleType,
        plateNumber: v.plateNumber ?? null,
        make: v.make ?? null,
        model: v.model ?? null,
        color: v.color ?? null,
        year: v.year ?? null,
      }));
    }
    if ((m = p.match(/^\/api\/rides\/([^/]+)\/(offers|trail)$/))) return send(ok(m[2] === 'offers' ? [] : { rideId: m[1], status: 'COMPLETED', pointCount: 0, points: [] }));
    if ((m = p.match(/^\/api\/rides\/([^/]+)\/breadcrumbs$/))) return send(ok(null));
    if ((m = p.match(/^\/api\/rides\/([^/]+)$/))) return send(ok(rides.get(m[1])));
    if (p === '/api/payments/me') return send(ok({ content: [...payments.values()].filter((x) => rides.get(x.rideId)?.riderId === me.id) }));
    if (p === '/api/payments/me/unsettled') return send(ok([...payments.values()].filter((x) => rides.get(x.rideId)?.riderId === me.id && !['SUCCEEDED', 'REFUNDED'].includes(x.status)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))));
    if ((m = p.match(/^\/api\/payments\/([^/]+)\/charge$/))) { const x = [...payments.values()].find((q) => q.id === m[1]); if (x.status !== 'REQUIRES_CONFIRMATION') x.status = 'SUCCEEDED'; return send(ok({ ...x, gateway: 'simulated', clientSecret: null })); }
    if ((m = p.match(/^\/api\/payments\/([^/]+)\/(confirm-simulated|refresh-status)$/))) { const x = [...payments.values()].find((q) => q.id === m[1]); x.status = 'SUCCEEDED'; return send(ok(x)); }
    if (p === '/api/payments/config') return send(ok({ gateway: process.env.PAY_GATEWAY === 'stripe' ? 'stripe' : 'simulated', publishableKey: null }));
    if ((m = p.match(/^\/api\/payments\/ride\/([^/]+)\/receipt$/))) { const x = payments.get(m[1]); return send(ok({ receiptNumber: 'R-1', paymentId: x.id, rideId: m[1], amount: x.amount, currency: 'EGP', status: x.status, paymentMethod: 'simulated', issuedAt: new Date().toISOString() })); }
    if (p === '/api/ratings') return send(ok(null));
    if (p === '/__notify') {
      const uid = me?.id ?? b.userId;
      if (!notifs.has(uid)) notifs.set(uid, []);
      notifs.get(uid).unshift({ id: id(), type: b.type ?? 'RIDE_ACCEPTED_DRIVER', title: b.title ?? '', body: b.body ?? 'Push check', read: false, createdAt: new Date().toISOString() });
      return send({ ok: true });
    }
    if (p === '/__pay') {
      const x = [...payments.values()].pop(); x.status = 'SUCCEEDED';
      const add = (uid, body) => { if (!notifs.has(uid)) notifs.set(uid, []); notifs.get(uid).unshift({ id: id(), type: 'PAYMENT_SUCCEEDED', title: 'Payment successful', body, read: false, createdAt: new Date().toISOString() }); };
      add(x.driverId, 'The rider paid ' + x.amount + ' EGP for this ride.');
      return send({ ok: true });
    }
    if (p === '/__seed-trips') {
      const n = Number(b.count ?? 0);
      for (let i = 0; i < n; i++) {
        const seeded = { id: id(), riderId: me.id, driverId: 'seed-driver', status: 'COMPLETED', vehicleType: 'STANDARD', pickupLat: 30.1, pickupLng: 31.2, dropoffLat: 30.2, dropoffLng: 31.3, requestedAt: new Date(Date.now() - (i + 1) * 86400000).toISOString(), completedAt: new Date(Date.now() - (i + 1) * 86400000).toISOString(), fare: null, proposedFare: null, estimatedFare: 60, distanceKm: 6, declinedBy: [], cancellation: null };
        rides.set(seeded.id, seeded);
      }
      if (b.rating != null) me.rating = Number(b.rating);
      return send({ ok: true, trips: [...rides.values()].filter((r) => r.riderId === me.id && r.status === 'COMPLETED').length, rating: me.rating });
    }
    if (p === '/__seed') {
      const at = Date.now() - 90000000;
      const r = { id: 'seed-' + seq++, riderId: me.id, driverId: 'drv-seed', status: 'COMPLETED', vehicleType: 'STANDARD', routeIndex: null, pickupLat: 30.19, pickupLng: 31.31, dropoffLat: 30.05, dropoffLng: 31.24, requestedAt: new Date(at).toISOString(), acceptedAt: new Date(at + 60000).toISOString(), startedAt: new Date(at + 300000).toISOString(), completedAt: new Date(at + 900000).toISOString(), fare: { baseFare: 20, distanceKm: 9.4, surgeMultiplier: 1, totalAmount: 55, currency: 'EGP' }, proposedFare: null, estimatedFare: null, distanceKm: 9.4, declinedBy: [], negotiatedAmount: null, cancellation: null };
      rides.set(r.id, r);
      const pay = { id: 'pay-' + r.id, rideId: r.id, driverId: r.driverId, amount: 55, currency: 'EGP', status: b.status ?? 'PENDING', createdAt: r.completedAt };
      payments.set(r.id, pay);
      return send({ ok: true, rideId: r.id, paymentId: pay.id });
    }
    if (p === '/__paystate') {
      const pay = payments.get(b.rideId) ?? [...payments.values()].pop();
      pay.status = b.status;
      return send({ ok: true, paymentId: pay.id, rideId: pay.rideId, status: pay.status });
    }
    if (p === '/__payments') return send([...payments.values()]);
    if (p === '/__alts') { state.alts = u.searchParams.get('on') === '1'; state.routeCalls = []; return send({ ok: true }); }
    if (p === '/__routecalls') return send(state.routeCalls);
    if (p === '/__fail-search') { state.searchFail = u.searchParams.get('on') === '1'; return send({ ok: true }); }
    if (p === '/__noavatar') { state.noAvatar = u.searchParams.get('on') === '1'; return send({ ok: true }); }
    send({ success: false, message: 'mock: unhandled ' + req.method + ' ' + p }, 404);
  } catch (e) { send({ success: false, message: String(e) }, 500); }
});

const web = http.createServer((req, res) => {
  let f = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
api.listen(8888); web.listen(8090);
console.log('mock on 8090/8888');
