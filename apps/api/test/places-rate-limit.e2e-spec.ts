import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { remoteSpot } from './helpers.js';

// PlacesThrottle() reads THROTTLE_PLACES_LIMIT when the controller class is defined, so the
// low limit is set before the application is imported (dynamically, in beforeAll), like
// public-rate-limit.e2e-spec.ts. Vitest gives every test file its own module registry.
const previous = process.env.THROTTLE_PLACES_LIMIT;
process.env.THROTTLE_PLACES_LIMIT = '2';

describe('places rate limit (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const spot = remoteSpot();
  const get = (headers: Record<string, string> = {}) =>
    http()
      .get('/v1/places/nearby')
      .query({ lat: spot.lat, lng: spot.lng })
      .set(headers);

  beforeAll(async () => {
    const { createTestApp } = await import('./create-app.js');
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
    process.env.THROTTLE_PLACES_LIMIT = previous;
  });

  it('answers 429 RATE_LIMITED once an IP exceeds THROTTLE_PLACES_LIMIT per minute', async () => {
    expect((await get()).status).toBe(200);
    expect((await get()).status).toBe(200);
    const res = await get();
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMITED');
  });

  it('behind the web proxy, each visitor (X-Forwarded-For) has its own bucket', async () => {
    const visitor = (n: number) => ({
      'x-forwarded-for': `198.51.100.${n}`,
      'x-patudos-proxy-secret': process.env.PROXY_SHARED_SECRET!,
    });
    const a = Math.floor(Math.random() * 120) + 1;
    const b = a + 120;
    expect((await get(visitor(a))).status).toBe(200);
    expect((await get(visitor(a))).status).toBe(200);
    expect((await get(visitor(a))).status).toBe(429);
    expect((await get(visitor(b))).status).toBe(200);
    expect((await get(visitor(b))).status).toBe(200);
    expect((await get(visitor(b))).status).toBe(429);
  });
});
