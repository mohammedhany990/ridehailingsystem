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
const pwdJwt = (u) => 'x.' + Buffer.from(JSON.stringify({ sub: u.id, userId: u.id, role: u.role, purpose: 'PASSWORD_CHANGE', exp: 9999999999 })).toString('base64url') + '.y';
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
      if (x.mustChangePassword) return send(ok({ mustChangePassword: true, passwordChangeToken: pwdJwt(x), userId: x.id, email: x.email, name: x.name, role: x.role }));
      return send(ok({ accessToken: jwt(x), refreshToken: jwt(x) }));
    }
    if (p === '/api/auth/change-password') {
      const t = (req.headers.authorization ?? '').replace('Bearer ', '');
      let payload = {};
      try { payload = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); } catch { payload = {}; }
      if (payload.purpose !== 'PASSWORD_CHANGE') return send({ success: false, message: 'This password change link is no longer valid' }, 401);
      const u = users.get(payload.sub);
      if (!u) return send({ success: false, message: 'This password change link is no longer valid' }, 401);
      if (u.password !== b.currentPassword) return send({ success: false, message: 'That is not your current password' }, 401);
      u.password = b.newPassword;
      u.mustChangePassword = false;
      return send(ok({ accessToken: jwt(u), refreshToken: jwt(u) }));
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
    if (p.startsWith('/api/drivers/admin/')) {
      if (!me || me.role !== 'ADMIN') return send({ success: false, message: 'Forbidden' }, 403);
      const driverId = p.split('/').pop();
      const driver = drivers.get(driverId);
      const vehicle = driver ? driver.vehicle : { vehicleType: 'STANDARD', plateNumber: 'PL-4482', make: 'Toyota', model: 'Corolla', color: 'White', year: 2019 };
      return send(ok({ id: 'dp-' + driverId, userId: driverId, licenseNumber: 'DL-77213', driverStatus: driver ? driver.status : 'OFFLINE', rating: 4.7, totalRatings: 64, totalRides: 128, createdAt: new Date(Date.now() - 86400000 * 20).toISOString(), vehicle }));
    }
    if (req.method === 'POST' && p === '/api/rides/admin/complaints') {
      if (!me || me.role !== 'ADMIN') return send({ success: false, message: 'Forbidden' }, 403);
      const ride = rides.get(String(b.rideId ?? ''));
      if (!ride) return send({ success: false, message: 'Ride not found' }, 404);
      const body = String(b.body ?? '').trim();
      const reason = String(b.reason ?? '').trim();
      if (!body) return send({ success: false, message: 'The complaint needs what the rider or driver said' }, 400);
      if (!reason) return send({ success: false, message: 'A reason is required' }, 400);
      const complaint = {
        id: 'cmp-' + (complaints.size + 1) + '-' + Math.random().toString(16).slice(2, 6),
        rideId: ride.id, riderId: ride.riderId, driverId: ride.driverId ?? null,
        category: String(b.category ?? 'OTHER'), body, status: 'OPEN', resolution: null,
        resolvedByEmail: null, resolvedAt: null, createdByEmail: me.email, createdAt: new Date().toISOString(),
      };
      complaints.set(complaint.id, complaint);
      auditEntry('COMPLAINT_CREATED', 'COMPLAINT', complaint.id, reason, me);
      return send(ok(complaintDetail(complaint)));
    }
    if (p.startsWith('/api/rides/admin') || p.startsWith('/api/auth/admin') || p.startsWith('/api/payments/admin')) {
      if (!me || me.role !== 'ADMIN') return send({ success: false, message: 'Forbidden' }, 403);
      const page = Number(u.searchParams.get('page') ?? 0);
      const size = Number(u.searchParams.get('size') ?? 20);
      if (p === '/api/rides/admin/stats') {
        const all = [...rides.values()];
        const byStatus = {};
        for (const s of ['REQUESTED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']) byStatus[s] = all.filter((r) => r.status === s).length;
        return send(ok({ totalRides: all.length, ridesToday: all.length, activeRides: byStatus.REQUESTED + byStatus.ACCEPTED + byStatus.IN_PROGRESS, ridesByStatus: byStatus }));
      }
      if (p === '/api/auth/admin/stats') {
        const all = [...users.values()];
        return send(ok({ totalUsers: all.length, riders: all.filter((x) => x.role === 'RIDER').length, drivers: all.filter((x) => x.role === 'DRIVER').length, admins: all.filter((x) => x.role === 'ADMIN').length, activeUsers: all.length }));
      }
      if (p === '/api/payments/admin/stats') {
        const all = [...payments.values()];
        const paid = all.filter((x) => x.status === 'SUCCEEDED');
        return send(ok({ totalPayments: all.length, succeededPayments: paid.length, failedPayments: all.filter((x) => x.status === 'FAILED').length, totalRevenue: paid.reduce((t, x) => t + x.amount, 0), revenueToday: paid.reduce((t, x) => t + x.amount, 0), currency: 'EGP' }));
      }
      if (p === '/api/auth/admin/users/lookup') {
        const ids = (u.searchParams.get('ids') ?? '').split(',').filter(Boolean);
        return send(ok(ids.map((x) => users.get(x)).filter(Boolean).map(userRow)));
      }
      if (p === '/api/auth/admin/users') {
        const q = (u.searchParams.get('q') ?? '').toLowerCase();
        const role = u.searchParams.get('role');
        let list = [...users.values()].filter((x) => !role || x.role === role).filter((x) => !q || (x.name + ' ' + x.email + ' ' + (x.phone ?? '')).toLowerCase().includes(q));
        list = list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return send(ok({ items: list.slice(page * size, page * size + size).map(userRow), total: list.length, page, size }));
      }
      let mm;
      if ((mm = p.match(/^\/api\/auth\/admin\/users\/([^/]+)$/))) {
        const found = users.get(mm[1]);
        return found ? send(ok(userRow(found))) : send({ success: false, message: 'User not found' }, 404);
      }
      if (p === '/api/rides/admin/rides') {
        const status = u.searchParams.get('status');
        const from = u.searchParams.get('from');
        const to = u.searchParams.get('to');
        const driverId = u.searchParams.get('driverId');
        const riderId = u.searchParams.get('riderId');
        const q = (u.searchParams.get('q') ?? '').toLowerCase();
        let list = [...rides.values()];
        if (status) list = list.filter((r) => status.split(',').includes(r.status));
        if (driverId) list = list.filter((r) => r.driverId === driverId);
        if (riderId) list = list.filter((r) => r.riderId === riderId);
        if (from) list = list.filter((r) => new Date(r.requestedAt) >= new Date(from));
        if (to) list = list.filter((r) => new Date(r.requestedAt) <= new Date(to + 'T23:59:59Z'));
        if (q) list = list.filter((r) => r.id.toLowerCase().includes(q));
        list = list.sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)));
        return send(ok({ items: list.slice(page * size, page * size + size).map(rideRow), total: list.length, page, size }));
      }
      if ((mm = p.match(/^\/api\/rides\/admin\/rides\/([^/]+)$/))) {
        const ride = rides.get(mm[1]);
        if (!ride) return send({ success: false, message: 'Ride not found' }, 404);
        return send(ok(rideDetail(ride)));
      }
      if ((mm = p.match(/^\/api\/rides\/admin\/rides\/([^/]+)\/(force-complete|force-cancel)$/))) {
        const ride = rides.get(mm[1]);
        if (!ride) return send({ success: false, message: 'Ride not found' }, 404);
        const reason = String(b.reason ?? '').trim();
        if (!reason) return send({ success: false, message: 'A reason is required' }, 400);
        if (mm[2] === 'force-complete') {
          if (ride.status !== 'IN_PROGRESS') return send({ success: false, message: 'Only a ride in progress can be force-completed' }, 409);
          ride.status = 'COMPLETED';
          ride.completedAt = new Date().toISOString();
          ride.fare = ride.fare ?? { baseFare: ride.estimatedFare ?? 35, distanceKm: ride.distanceKm ?? 0, surgeMultiplier: 1, totalAmount: Math.max(ride.estimatedFare ?? 35, 35), currency: 'EGP' };
          if (!payments.has(ride.id)) payments.set(ride.id, { id: 'pay-' + ride.id, rideId: ride.id, riderId: ride.riderId, driverId: ride.driverId, amount: ride.fare.totalAmount, currency: 'EGP', status: 'PENDING', createdAt: new Date().toISOString() });
        } else {
          if (ride.status === 'COMPLETED' || ride.status === 'CANCELLED') return send({ success: false, message: 'This ride is already ' + ride.status }, 409);
          ride.status = 'CANCELLED';
          ride.cancellation = { cancelledBy: 'ADMIN', reason, cancelledAt: new Date().toISOString(), cancellationFee: null };
        }
        const entry = auditEntry(mm[2] === 'force-complete' ? 'RIDE_FORCE_COMPLETE' : 'RIDE_FORCE_CANCEL', 'RIDE', ride.id, reason, me);
        return send(ok({ ride: rideRow(ride), audit: entry, openRideId: null }));
      }
      if ((mm = p.match(/^\/api\/rides\/admin\/drivers\/([^/]+)\/release$/))) {
        const reason = String(b.reason ?? '').trim();
        if (!reason) return send({ success: false, message: 'A reason is required' }, 400);
        const open = [...rides.values()].find((r) => r.driverId === mm[1] && r.status === 'IN_PROGRESS');
        const entry = auditEntry('DRIVER_RELEASED', 'DRIVER', mm[1], reason, me);
        return send(ok({ ride: null, audit: entry, openRideId: open ? open.id : null }));
      }
      if (p === '/api/rides/admin/audit') {
        const action = u.searchParams.get('action');
        const targetId = u.searchParams.get('targetId');
        let list = [...adminAudit].filter((x) => !action || x.action === action).filter((x) => !targetId || x.targetId === targetId);
        list = list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return send(ok({ items: list.slice(page * size, page * size + size), total: list.length, page, size }));
      }
      if ((mm = p.match(/^\/api\/auth\/admin\/users\/([^/]+)\/(suspend|reinstate)$/))) {
        const target = users.get(mm[1]);
        if (!target) return send({ success: false, message: 'User not found' }, 404);
        const reason = String(b.reason ?? '').trim();
        if (!reason) return send({ success: false, message: 'A reason is required' }, 400);
        target.suspended = mm[2] === 'suspend';
        target.suspensionReason = mm[2] === 'suspend' ? reason : null;
        const accountEntry = auditEntry(mm[2] === 'suspend' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_REINSTATED',
          target.role === 'DRIVER' ? 'DRIVER' : 'RIDER', target.id, reason, me);
        adminAudit.shift();
        accountAudit.unshift(accountEntry);
        return send(ok(userRow(target)));
      }
      if (p === '/api/auth/admin/audit') {
        const targetId = u.searchParams.get('targetId');
        const targetType = u.searchParams.get('targetType');
        const list = [...accountAudit]
          .filter((x) => !targetId || x.targetId === targetId)
          .filter((x) => !targetType || x.targetType === targetType)
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return send(ok({ items: list, total: list.length, page: 0, size: 50 }));
      }
      if ((mm = p.match(/^\/api\/payments\/admin\/ride\/([^/]+)$/))) {
        const pay = payments.get(mm[1]);
        return send(ok(pay ? { id: pay.id, rideId: pay.rideId, riderId: pay.riderId, driverId: pay.driverId, amount: pay.amount, currency: pay.currency, status: pay.status, createdAt: pay.createdAt } : null));
      }
      if (p === '/api/rides/admin/complaints') {
        const status = u.searchParams.get('status');
        let list = [...complaints.values()].filter((x) => !status || x.status === status);
        list = list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return send(ok({ items: list.slice(page * size, page * size + size), total: list.length, page, size }));
      }
      if ((mm = p.match(/^\/api\/rides\/admin\/complaints\/([^/]+)\/status$/))) {
        const complaint = complaints.get(mm[1]);
        if (!complaint) return send({ success: false, message: 'Complaint not found' }, 404);
        const next = String(b.status ?? '').trim().toUpperCase();
        if (complaint.status === 'RESOLVED' || complaint.status === 'DISMISSED') return send({ success: false, message: 'This complaint is already ' + complaint.status }, 409);
        const resolution = String(b.resolution ?? '').trim();
        if ((next === 'RESOLVED' || next === 'DISMISSED') && !resolution) return send({ success: false, message: 'Closing a complaint needs what was decided' }, 400);
        complaint.status = next;
        if (resolution) {
          complaint.resolution = resolution;
          complaint.resolvedByEmail = me.email;
          complaint.resolvedAt = new Date().toISOString();
        }
        auditEntry('COMPLAINT_' + next, 'COMPLAINT', complaint.id, resolution || ('Complaint moved to ' + next), me);
        return send(ok(complaintDetail(complaint)));
      }
      if ((mm = p.match(/^\/api\/rides\/admin\/complaints\/([^/]+)$/))) {
        const complaint = complaints.get(mm[1]);
        return complaint ? send(ok(complaintDetail(complaint))) : send({ success: false, message: 'Complaint not found' }, 404);
      }
      if (p === '/api/payments/admin/settings') {
        return send(ok({ commissionPercent: moneySettings.commissionPercent }));
      }
      if (p === '/api/payments/admin/settings/commission') {
        const percent = Number(u.searchParams.get('percent'));
        const reason = String(u.searchParams.get('reason') ?? '').trim();
        if (!reason) return send({ success: false, message: 'A reason is required' }, 400);
        if (!(percent >= 0 && percent <= 90)) return send({ success: false, message: 'Commission must be between 0 and 90 percent' }, 400);
        const previous = moneySettings.commissionPercent;
        moneySettings.commissionPercent = percent;
        moneyAuditEntry('COMMISSION_UPDATED', 'SETTING', 'commission_percent', reason, me, 'from=' + previous + '; to=' + percent);
        return send(ok({ commissionPercent: percent }));
      }
      if ((mm = p.match(/^\/api\/payments\/admin\/payments\/([^/]+)\/refund$/))) {
        const pay = [...payments.values()].find((x) => x.id === mm[1]);
        if (!pay) return send({ success: false, message: 'Payment not found' }, 404);
        const reason = String(b.reason ?? '').trim();
        if (!reason) return send({ success: false, message: 'A reason is required' }, 400);
        if (pay.status !== 'SUCCEEDED') return send({ success: false, message: 'Only a succeeded payment can be refunded. This one is ' + pay.status }, 409);
        pay.status = 'REFUNDED';
        moneyAuditEntry('PAYMENT_REFUNDED', 'PAYMENT', pay.id, reason, me, 'amount=' + pay.amount + ' ' + pay.currency);
        return send(ok({ id: pay.id, rideId: pay.rideId, riderId: pay.riderId, driverId: pay.driverId, amount: pay.amount, currency: pay.currency, status: pay.status, createdAt: pay.createdAt }));
      }
      if (p === '/api/payments/admin/payouts') {
        return send(ok(payoutRows(new Date(u.searchParams.get('from')), new Date(u.searchParams.get('to')))));
      }
      if ((mm = p.match(/^\/api\/payments\/admin\/payouts\/([^/]+)\/mark-paid$/))) {
        const from = new Date(u.searchParams.get('from'));
        const to = new Date(u.searchParams.get('to'));
        const reason = String(u.searchParams.get('reason') ?? '').trim();
        if (!reason) return send({ success: false, message: 'A reason is required' }, 400);
        const row = payoutRows(from, to).find((x) => x.driverId === mm[1]);
        if (!row) return send({ success: false, message: 'This driver has no paid rides in that period' }, 409);
        if (row.paid) return send({ success: false, message: 'This payout was already marked paid' }, 409);
        payoutMarks.set(mm[1] + '|' + from.toISOString() + '|' + to.toISOString(), { driverId: mm[1], markedByEmail: me.email, markedAt: new Date().toISOString() });
        moneyAuditEntry('PAYOUT_MARKED_PAID', 'DRIVER', mm[1], reason, me, 'net=' + row.netAmount + ' ' + row.currency + '; rides=' + row.rideCount);
        return send(ok(payoutRows(from, to).find((x) => x.driverId === mm[1])));
      }
      if (p === '/api/payments/admin/audit') {
        const limit = Number(u.searchParams.get('limit') ?? 100);
        const targetId = u.searchParams.get('targetId');
        const list = moneyAudit.filter((x) => !targetId || x.targetId === targetId);
        return send(ok(list.slice(0, limit)));
      }
      return send({ success: false, message: 'mock: unhandled admin ' + req.method + ' ' + p }, 404);
    }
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

const adminAudit = [];
const accountAudit = [];
const moneyAudit = [];
const moneySettings = { commissionPercent: 20 };
const complaints = new Map();

function complaintDetail(complaint) {
  const actions = adminAudit.filter((a) => a.targetType === 'COMPLAINT' && a.targetId === complaint.id);
  return { complaint, adminActions: actions };
}
const payoutMarks = new Map();
let adminRideSeq = 0;

function moneyAuditEntry(action, targetType, targetId, reason, actor, details) {
  const entry = {
    id: 'mau-' + (moneyAudit.length + 1) + '-' + Math.random().toString(16).slice(2, 7),
    actorId: actor ? actor.id : 'admin', actorEmail: actor ? actor.email : 'ops@ryde.local', actorRole: 'ADMIN',
    action, targetType, targetId, reason, details, createdAt: new Date().toISOString(),
  };
  moneyAudit.unshift(entry);
  return entry;
}

function payoutRows(from, to) {
  const percent = moneySettings.commissionPercent;
  const byDriver = new Map();
  for (const pay of payments.values()) {
    if (pay.status !== 'SUCCEEDED' || !pay.driverId) continue;
    const at = new Date(pay.createdAt);
    if (at < from || at >= to) continue;
    if (!byDriver.has(pay.driverId)) byDriver.set(pay.driverId, []);
    byDriver.get(pay.driverId).push(pay);
  }
  const rows = [];
  for (const [driverId, list] of byDriver) {
    const gross = list.reduce((total, pay) => total + pay.amount, 0);
    const commission = Math.round(gross * percent) / 100;
    const mark = payoutMarks.get(driverId + '|' + from.toISOString() + '|' + to.toISOString());
    rows.push({
      driverId, rideCount: list.length, grossAmount: gross, commissionAmount: commission,
      netAmount: Math.round((gross - commission) * 100) / 100, currency: list[0].currency,
      paid: !!mark, payoutId: mark ? 'po-' + driverId : null,
      markedByEmail: mark ? mark.markedByEmail : null, markedAt: mark ? mark.markedAt : null,
    });
  }
  rows.sort((a, b) => b.netAmount - a.netAmount);
  return rows;
}

function userRow(u) {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone ?? null, role: u.role, enabled: u.verified !== false, rating: u.rating ?? null, suspended: !!u.suspended, suspensionReason: u.suspensionReason ?? null, createdAt: u.createdAt };
}

function rideRow(r) {
  return {
    id: r.id, status: r.status, vehicleType: r.vehicleType, riderId: r.riderId, driverId: r.driverId ?? null,
    pickupLat: r.pickupLat, pickupLng: r.pickupLng, dropoffLat: r.dropoffLat, dropoffLng: r.dropoffLng,
    requestedAt: r.requestedAt, acceptedAt: r.acceptedAt ?? null, startedAt: r.startedAt ?? null, completedAt: r.completedAt ?? null,
    distanceKm: r.distanceKm ?? null, estimatedFare: r.estimatedFare ?? null,
    fareTotal: r.fare ? r.fare.totalAmount : null, currency: r.fare ? r.fare.currency : 'EGP',
    cancellationReason: r.cancellation ? r.cancellation.reason : null,
    cancelledBy: r.cancellation ? r.cancellation.cancelledBy : null,
    cancellationFee: r.cancellation ? r.cancellation.cancellationFee : null,
  };
}

function auditEntry(action, targetType, targetId, reason, actor) {
  const entry = {
    id: 'au-' + (adminAudit.length + 1) + '-' + Math.random().toString(16).slice(2, 7),
    actorId: actor ? actor.id : 'admin', actorEmail: actor ? actor.email : 'ops@ryde.local', actorRole: 'ADMIN',
    action, targetType, targetId, reason, details: null, createdAt: new Date().toISOString(),
  };
  adminAudit.unshift(entry);
  return entry;
}

function rideDetail(ride) {
  const steps = [];
  if (ride.requestedAt) steps.push({ status: 'REQUESTED', at: ride.requestedAt, actor: 'RIDER', note: null });
  if (ride.acceptedAt) steps.push({ status: 'ACCEPTED', at: ride.acceptedAt, actor: 'DRIVER', note: null });
  if (ride.startedAt) steps.push({ status: 'IN_PROGRESS', at: ride.startedAt, actor: 'DRIVER', note: null });
  if (ride.completedAt) steps.push({ status: 'COMPLETED', at: ride.completedAt, actor: 'DRIVER', note: null });
  const actions = adminAudit.filter((a) => a.targetType === 'RIDE' && a.targetId === ride.id);
  const cancelledByOperator = actions.some((a) => a.action === 'RIDE_FORCE_CANCEL');
  if (ride.cancellation && !cancelledByOperator) steps.push({ status: 'CANCELLED', at: ride.cancellation.cancelledAt, actor: ride.cancellation.cancelledBy, note: ride.cancellation.reason });
  for (const a of actions) steps.push({ status: a.action, at: a.createdAt, actor: 'ADMIN', note: a.reason });
  steps.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return { ride: rideRow(ride), proposedFare: ride.proposedFare ?? null, negotiatedAmount: ride.negotiatedAmount ?? null, routeIndex: ride.routeIndex ?? null, promoCode: ride.promoCode ?? null, timeline: steps, adminActions: actions };
}

function ensureAdminData() {
  if (users.size > 0) return;
  const mk = (name, email, phone, role, rating) => {
    const u = { id: id(), name, email, phone, role, password: 'RydeAdmin!2026', verified: true, rating, avatarUrl: null, createdAt: new Date(Date.now() - 86400000 * 30).toISOString() };
    users.set(u.id, u);
    return u;
  };
  const admin = mk('Nour Hassan', 'ops@ryde.local', '+201000000001', 'ADMIN', null);
  admin.mustChangePassword = true;
  const r1 = mk('Mariam Adel', 'mariam@t.test', '+201000000002', 'RIDER', 4.9);
  const r2 = mk('Youssef Kamal', 'youssef@t.test', '+201000000003', 'RIDER', 4.7);
  const d1 = mk('Ahmed Samir', 'ahmed@t.test', '+201000000004', 'DRIVER', 4.8);
  const d2 = mk('Mostafa Gamal', 'mostafa@t.test', '+201000000005', 'DRIVER', 4.6);
  const d3 = mk('Hassan Ali', 'hassan@t.test', '+201000000006', 'DRIVER', 4.4);
  const now = Date.now();
  const at = (minutes) => new Date(now - minutes * 60000).toISOString();
  const add = (o) => {
    const ride = { id: 'ride-' + (++adminRideSeq) + '-0f3a', vehicleType: 'STANDARD', routeIndex: 0, declinedBy: [], pickupLat: 30.3125, pickupLng: 31.3176, dropoffLat: 30.3456, dropoffLng: 31.4012, distanceKm: 6.4, estimatedFare: 78, proposedFare: null, negotiatedAmount: null, promoCode: null, fare: null, cancellation: null, ...o };
    rides.set(ride.id, ride);
    return ride;
  };
  const stuck = add({ riderId: r1.id, driverId: d1.id, status: 'IN_PROGRESS', requestedAt: at(52), acceptedAt: at(47), startedAt: at(31) });
  const paid = add({ riderId: r2.id, driverId: d2.id, status: 'COMPLETED', requestedAt: at(180), acceptedAt: at(176), startedAt: at(170), completedAt: at(150), fare: { baseFare: 62, distanceKm: 6.4, surgeMultiplier: 1, totalAmount: 62, currency: 'EGP' } });
  payments.set(paid.id, { id: 'pay-' + paid.id, rideId: paid.id, riderId: r2.id, driverId: d2.id, amount: 62, currency: 'EGP', status: 'SUCCEEDED', createdAt: at(149) });
  const unpaid = add({ riderId: r1.id, driverId: d3.id, status: 'COMPLETED', requestedAt: at(1440), acceptedAt: at(1436), startedAt: at(1430), completedAt: at(1400), fare: { baseFare: 55, distanceKm: 5.1, surgeMultiplier: 1, totalAmount: 55, currency: 'EGP' } });
  payments.set(unpaid.id, { id: 'pay-' + unpaid.id, rideId: unpaid.id, riderId: r1.id, driverId: d3.id, amount: 55, currency: 'EGP', status: 'PENDING', createdAt: at(1399) });
  add({ riderId: r2.id, status: 'REQUESTED', requestedAt: at(4) });
  add({ riderId: r1.id, driverId: d2.id, status: 'ACCEPTED', requestedAt: at(12), acceptedAt: at(9) });
  add({ riderId: r2.id, driverId: d1.id, status: 'CANCELLED', requestedAt: at(300), acceptedAt: at(296), cancellation: { cancelledBy: 'RIDER', reason: 'Driver was too far away', cancelledAt: at(294), cancellationFee: 10 } });
  add({ riderId: r2.id, driverId: d3.id, status: 'IN_PROGRESS', requestedAt: at(95), acceptedAt: at(90), startedAt: at(70) });
  const older = add({ riderId: r1.id, driverId: d1.id, status: 'COMPLETED', requestedAt: at(2880), acceptedAt: at(2875), startedAt: at(2870), completedAt: at(2840), fare: { baseFare: 41, distanceKm: 3.8, surgeMultiplier: 1, totalAmount: 41, currency: 'EGP' } });
  payments.set(older.id, { id: 'pay-' + older.id, rideId: older.id, riderId: r1.id, driverId: d1.id, amount: 41, currency: 'EGP', status: 'SUCCEEDED', createdAt: at(2839) });
  const big = add({ riderId: r2.id, driverId: d3.id, status: 'COMPLETED', requestedAt: at(4300), acceptedAt: at(4295), startedAt: at(4290), completedAt: at(4250), fare: { baseFare: 130, distanceKm: 12.2, surgeMultiplier: 1, totalAmount: 130, currency: 'EGP' } });
  payments.set(big.id, { id: 'pay-' + big.id, rideId: big.id, riderId: r2.id, driverId: d3.id, amount: 130, currency: 'EGP', status: 'SUCCEEDED', createdAt: at(4249) });
  const seedComplaint = (ride, category, body, status, resolution) => {
    const complaint = {
      id: 'cmp-' + (complaints.size + 1) + '-a1b2', rideId: ride.id, riderId: ride.riderId, driverId: ride.driverId ?? null,
      category, body, status, resolution: resolution ?? null,
      resolvedByEmail: resolution ? 'ops@ryde.local' : null, resolvedAt: resolution ? at(600) : null,
      createdByEmail: 'ops@ryde.local', createdAt: at(700 + complaints.size * 30),
    };
    complaints.set(complaint.id, complaint);
  };
  const seedAudit = (action, targetType, targetId, reason, minutesAgo) => {
    const entry = {
      id: 'au-seed-' + (adminAudit.length + 1), actorId: admin.id, actorEmail: admin.email, actorRole: 'ADMIN',
      action, targetType, targetId, reason, details: null, createdAt: at(minutesAgo),
    };
    adminAudit.push(entry);
    return entry;
  };
  seedAudit('RIDE_FORCE_COMPLETE', 'RIDE', older.id, 'Driver app froze at the drop-off, ride closed from the console', 2820);
  seedAudit('DRIVER_RELEASED', 'DRIVER', d2.id, 'Driver stuck on an accepted ride after a network drop', 210);
  accountAudit.push({ ...seedAudit('ACCOUNT_SUSPENDED', 'DRIVER', d3.id, 'Rider reported an unsafe drop-off, suspended pending review', 1560) });
  adminAudit.pop();
  accountAudit.push({ ...seedAudit('ACCOUNT_REINSTATED', 'DRIVER', d3.id, 'Reviewed the trip recording, reinstated with a warning', 640) });
  adminAudit.pop();
  seedComplaint(stuck, 'SAFETY', 'Rider says the driver was on the phone the whole way and missed the turn.', 'OPEN', null);
  seedComplaint(paid, 'FARE', 'Rider was charged more than the quote shown before the trip.', 'IN_REVIEW', null);
  seedComplaint(older, 'ROUTE', 'Driver took a long detour through the market street.', 'RESOLVED', 'Fare adjusted by 15 EGP and the driver was reminded of the route policy.');
  return stuck;
}
ensureAdminData();
