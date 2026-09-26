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
process.env.THROTTLE_PUBLIC_LIMIT = '2';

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
});
