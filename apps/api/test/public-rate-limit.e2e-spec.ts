import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestAlert,
  createTestAnimal,
  minutesAgo,
  registerUser,
  remoteSpot,
} from './helpers.js';

// PublicThrottle() reads THROTTLE_PUBLIC_LIMIT when the controller class is defined, so the
// low limit is set before the application is imported (dynamically, in beforeAll; the static
// imports above load no application code). Vitest gives every test file its own module
// registry, so the other suites keep the e2e limit.
const previousLimit = process.env.THROTTLE_PUBLIC_LIMIT;
const previousDevicesLimit = process.env.THROTTLE_DEVICES_LIMIT;
process.env.THROTTLE_PUBLIC_LIMIT = '2';
process.env.THROTTLE_DEVICES_LIMIT = '2';

describe('public endpoints rate limit (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const { createTestApp } = await import('./create-app.js');
    app = await createTestApp();
  });
  afterAll(async () => {
    const { flushBackgroundJobs } =
      await import('../src/common/after-response.js');
    await flushBackgroundJobs();
    await app.close();
    process.env.THROTTLE_PUBLIC_LIMIT = previousLimit;
    process.env.THROTTLE_DEVICES_LIMIT = previousDevicesLimit;
  });

  it('answers 429 RATE_LIMITED once an IP exceeds THROTTLE_PUBLIC_LIMIT per hour', async () => {
    const owner = await registerUser(app);
    const animal = await createTestAnimal(app, owner.auth);
    const spot = remoteSpot();
    const alert = await createTestAlert(app, owner.auth, animal.id, {
      lastSeenLocation: spot,
    });
    const url = `/v1/public/alerts/${alert.publicSlug}/sightings`;
    const body = { seenAt: minutesAgo(5), location: spot };

    await http().post(url).send(body).expect(201);
    await http().post(url).send(body).expect(201);
    const res = await http().post(url).send(body).expect(429);
    expect(res.body.code).toBe('RATE_LIMITED');

    // Each public POST route has its own bucket; reads are not limited this way.
    const haveIt = `/v1/public/alerts/${alert.publicSlug}/have-it`;
    await http().post(haveIt).send({ note: 'Tenho-o comigo' }).expect(201);
    await http().post(haveIt).send({ note: 'Tenho-o comigo' }).expect(201);
    await http().post(haveIt).send({ note: 'Tenho-o comigo' }).expect(429);
    await http().get(`/v1/public/alerts/${alert.publicSlug}`).expect(200);
    await http().get(`/v1/public/alerts/${alert.publicSlug}`).expect(200);
    await http().get(`/v1/public/alerts/${alert.publicSlug}`).expect(200);
  });
  it('limits "Encontrei este animal" from the QR page per IP too (429 after the limit)', async () => {
    const owner = await registerUser(app);
    const animal = await createTestAnimal(app, owner.auth);
    // A visitor of its own (through the web proxy) so the other tests' buckets don't count.
    const headers = {
      'x-forwarded-for': `192.0.2.${Math.floor(Math.random() * 250) + 1}`,
      'x-patudos-proxy-secret': process.env.PROXY_SHARED_SECRET!,
    };
    const url = `/v1/public/qr/${animal.qrToken}/found`;
    const post = () =>
      http().post(url).set(headers).send({ message: 'Olá, está comigo' });
    expect((await post()).status).toBe(201);
    expect((await post()).status).toBe(201);
    const res = await post();
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMITED');
    // The page itself is not limited this way.
    for (let i = 0; i < 3; i += 1)
      await http()
        .get(`/v1/public/qr/${animal.qrToken}`)
        .set(headers)
        .expect(200);
  });

  it('trusts X-Forwarded-For only with the proxy secret, so spoofing it cannot pick a bucket', async () => {
    const owner = await registerUser(app);
    const animal = await createTestAnimal(app, owner.auth);
    const spot = remoteSpot();
    const alert = await createTestAlert(app, owner.auth, animal.id, {
      lastSeenLocation: spot,
    });
    const url = `/v1/public/alerts/${alert.publicSlug}/sightings`;
    const body = { seenAt: minutesAgo(5), location: spot };
    const secret = process.env.PROXY_SHARED_SECRET!;
    expect(secret).toBeTruthy();
    const post = (headers: Record<string, string> = {}) =>
      http().post(url).set(headers).send(body);
    // Random documentation-range addresses so reruns on a kept database do not collide.
    const ip = () => `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
    const visitorA = ip();
    let visitorB = ip();
    while (visitorB === visitorA) visitorB = ip();

    // Vouched for by the web server: one bucket per visitor.
    const asWeb = (visitor: string) => ({
      'x-forwarded-for': visitor,
      'x-patudos-proxy-secret': secret,
    });
    expect((await post(asWeb(visitorA))).status).toBe(201);
    expect((await post(asWeb(visitorA))).status).toBe(201);
    expect((await post(asWeb(visitorA))).status).toBe(429);
    expect((await post(asWeb(visitorB))).status).toBe(201);

    // Without the secret the header is ignored: every request lands in the socket's bucket.
    let status = 0;
    for (let i = 0; i < 3 && status !== 429; i += 1)
      status = (await post()).status;
    expect(status).toBe(429);
    const spoofed = await post({ 'x-forwarded-for': '203.0.113.99' });
    expect(spoofed.status).toBe(429);
    expect(spoofed.body.code).toBe('RATE_LIMITED');
    const wrongSecret = await post({
      'x-forwarded-for': '203.0.113.98',
      'x-patudos-proxy-secret': `${secret}-wrong`,
    });
    expect(wrongSecret.status).toBe(429);
  });

  it('serves the public alert and poster with a short public cache', async () => {
    const owner = await registerUser(app);
    const animal = await createTestAnimal(app, owner.auth);
    const alert = await createTestAlert(app, owner.auth, animal.id, {
      lastSeenLocation: remoteSpot(),
    });
    const page = await http()
      .get(`/v1/public/alerts/${alert.publicSlug}`)
      .expect(200);
    expect(page.headers['cache-control']).toBe('public, max-age=60');
    const poster = await http()
      .get(`/v1/public/alerts/${alert.publicSlug}/poster.pdf`)
      .expect(200);
    expect(poster.headers['cache-control']).toBe('public, max-age=60');
  });
  it('keys authenticated requests per user, not per IP', async () => {
    const first = await registerUser(app);
    const second = await registerUser(app);
    const register = (auth: { Authorization: string }) =>
      http()
        .post('/v1/me/devices')
        .set(auth)
        .send({
          expoPushToken: `ExponentPushToken[${Math.random().toString(36).slice(2)}]`,
          platform: 'android',
        });
    // Same socket for both users: only the user's own bucket counts.
    expect((await register(first.auth)).status).toBe(201);
    expect((await register(first.auth)).status).toBe(201);
    expect((await register(first.auth)).status).toBe(429);
    expect((await register(second.auth)).status).toBe(201);
  });
});
