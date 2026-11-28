import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://localhost:8080';
const rateLimited = new Counter('rate_limited_429');

export const options = {
  scenarios: {
    estimates: {
      executor: 'constant-arrival-rate',
      rate: 15,
      timeUnit: '1s',
      duration: '45s',
      preAllocatedVUs: 20,
      maxVUs: 60,
      exec: 'estimate',
    },
    locations: {
      executor: 'constant-arrival-rate',
      rate: 15,
      timeUnit: '1s',
      duration: '45s',
      preAllocatedVUs: 20,
      maxVUs: 60,
      exec: 'location',
    },
    history: {
      executor: 'constant-arrival-rate',
      rate: 10,
      timeUnit: '1s',
      duration: '45s',
      preAllocatedVUs: 10,
      maxVUs: 40,
      exec: 'history',
    },
    burst: {
      executor: 'constant-arrival-rate',
      rate: 120,
      timeUnit: '1s',
      duration: '10s',
      startTime: '50s',
      preAllocatedVUs: 60,
      maxVUs: 150,
      exec: 'burst',
    },
  },
  thresholds: {
    'http_req_failed{scenario:estimates}': ['rate<0.01'],
    'http_req_failed{scenario:locations}': ['rate<0.01'],
    'http_req_failed{scenario:history}': ['rate<0.01'],
    'http_req_duration{scenario:estimates}': ['p(95)<800'],
    'http_req_duration{scenario:locations}': ['p(95)<800'],
    'http_req_duration{scenario:history}': ['p(95)<800'],
    rate_limited_429: ['count>0'],
  },
};

const headers = (token) => ({ headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });

export function estimate() {
  const r = http.post(
    `${BASE}/api/pricing/estimate`,
    JSON.stringify({ pickupLat: 30.0444, pickupLng: 31.2357, dropoffLat: 30.0626, dropoffLng: 31.2497, vehicleType: 'STANDARD', distanceKm: 3.2, durationMin: 11 }),
    headers(__ENV.RIDER_TOKEN),
  );
  check(r, { 'estimate 200': (x) => x.status === 200 });
}

export function location() {
  const jitter = (Math.random() - 0.5) * 0.002;
  const r = http.post(
    `${BASE}/api/location/update`,
    JSON.stringify({ driverId: __ENV.DRIVER_ID, latitude: 30.0444 + jitter, longitude: 31.2357 + jitter }),
    headers(__ENV.DRIVER_TOKEN),
  );
  check(r, { 'location 200': (x) => x.status === 200 });
}

export function history() {
  const r = http.get(`${BASE}/api/rides/rider/history`, headers(__ENV.RIDER_TOKEN));
  check(r, { 'history 200': (x) => x.status === 200 });
}

export function burst() {
  const r = http.get(`${BASE}/api/rides/rider/history`, headers(__ENV.BURST_TOKEN));
  if (r.status === 429) rateLimited.add(1);
  check(r, { 'burst answered (200 or 429)': (x) => x.status === 200 || x.status === 429 });
}
