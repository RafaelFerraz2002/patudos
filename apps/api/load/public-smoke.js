/* global __ENV */
// k6 smoke test of the anonymous, shareable endpoints (the ones a viral alert hits):
// public alert page data, map viewport and the A4 poster PDF. 20 VUs for 30 s.
//
//   PROXY_SECRET=dev-only-proxy-secret-change-me k6 run apps/api/load/public-smoke.js
//   BASE_URL=https://api.example.pt SLUG=bolinhas-abc123 k6 run apps/api/load/public-smoke.js
//
// Env: BASE_URL (default http://localhost:3000); SLUG (default: first ACTIVE alert near Porto);
// BBOX (minLng,minLat,maxLng,maxLat; default central Porto); PROXY_SECRET (optional: the API's
// PROXY_SHARED_SECRET, so every iteration looks like a different visitor behind the web/Caddy
// instead of one IP hitting THROTTLE_DEFAULT_LIMIT). Not part of CI; see docs/operacoes.md.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const BBOX = __ENV.BBOX || '-8.70,41.10,-8.55,41.20';
const PROXY_SECRET = __ENV.PROXY_SECRET || '';

export const options = {
  scenarios: {
    smoke: { executor: 'constant-vus', vus: 20, duration: '30s' },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:alert}': ['p(95)<500'],
    'http_req_duration{endpoint:map}': ['p(95)<500'],
    'http_req_duration{endpoint:poster}': ['p(95)<500'],
  },
};

export function setup() {
  if (!PROXY_SECRET) {
    console.warn(
      'PROXY_SECRET is not set: every request comes from one IP, so THROTTLE_DEFAULT_LIMIT ' +
        '(120/min) turns most of them into 429 and the error threshold fails. For latency numbers ' +
        "pass the API's PROXY_SHARED_SECRET (dev compose: PROXY_SECRET=dev-only-proxy-secret-change-me).",
    );
  }
  if (__ENV.SLUG) return { slug: __ENV.SLUG };
  const res = http.get(
    `${BASE_URL}/v1/alerts/nearby?lat=41.1579&lng=-8.6291&radiusKm=10`,
  );
  const alert = res.status === 200 ? res.json('items.0') : null;
  if (!alert)
    throw new Error(
      `No alert near Porto (${res.status}); run pnpm seed or pass SLUG`,
    );
  return { slug: alert.publicSlug };
}

function visitorHeaders() {
  if (!PROXY_SECRET) return {};
  const octet = () => Math.floor(Math.random() * 254) + 1;
  return {
    'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}`,
    'x-patudos-proxy-secret': PROXY_SECRET,
  };
}

export default function (data) {
  const headers = visitorHeaders();
  const slug = encodeURIComponent(data.slug);

  const alert = http.get(`${BASE_URL}/v1/public/alerts/${slug}`, {
    headers,
    tags: { endpoint: 'alert' },
  });
  check(alert, { 'alert 200': (r) => r.status === 200 });

  const map = http.get(`${BASE_URL}/v1/map?bbox=${BBOX}`, {
    headers,
    tags: { endpoint: 'map' },
  });
  check(map, { 'map 200': (r) => r.status === 200 });

  const poster = http.get(`${BASE_URL}/v1/public/alerts/${slug}/poster.pdf`, {
    headers,
    tags: { endpoint: 'poster' },
    responseType: 'none',
  });
  check(poster, {
    'poster 200': (r) => r.status === 200,
    'poster is a PDF': (r) =>
      String(r.headers['Content-Type']).startsWith('application/pdf'),
  });

  sleep(1);
}
