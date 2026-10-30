import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestOrganization,
  makeAdmin,
  minutesAgo,
  registerUser,
  remoteSpot,
  reviewTestOrganization,
  type TestUser,
} from './helpers.js';

// FoundThrottle reads its limits when the controller class is defined, so the low limits are
// set before the application is imported (dynamically, in beforeAll), like
// public-rate-limit.e2e-spec.ts. Vitest gives every file its own module registry.
const previous = {
  THROTTLE_FOUND_LIMIT: process.env.THROTTLE_FOUND_LIMIT,
  THROTTLE_ORG_FOUND_LIMIT: process.env.THROTTLE_ORG_FOUND_LIMIT,
};
process.env.THROTTLE_FOUND_LIMIT = '2';
process.env.THROTTLE_ORG_FOUND_LIMIT = '4';

describe('found reports rate limit for organizations (e2e, decision 72)', () => {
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
    Object.assign(process.env, previous);
  });

  const report = (user: TestUser) =>
    http()
      .post('/v1/found-reports')
      .set(user.auth)
      .send({
        species: 'CAT',
        size: 'SMALL',
        colors: ['GREY'],
        sex: 'UNKNOWN',
        custody: 'WITH_ME',
        location: remoteSpot(),
        foundAt: minutesAgo(5),
      });

  it('a verified organization goes past the personal limit; a personal account does not', async () => {
    const person = await registerUser(app);
    expect((await report(person)).status).toBe(201);
    expect((await report(person)).status).toBe(201);
    const limited = await report(person);
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');

    const admin = await registerUser(app);
    await makeAdmin(app, admin.user.id);
    const orgUser = await registerUser(app);
    const org = await createTestOrganization(app, orgUser.auth);
    await reviewTestOrganization(app, admin.auth, org.id);
    for (let i = 0; i < 4; i += 1) {
      expect((await report(orgUser)).status).toBe(201);
    }
    expect((await report(orgUser)).status).toBe(429);
  });

  it('an organization still under review has the personal limit', async () => {
    const pending = await registerUser(app);
    await createTestOrganization(app, pending.auth);
    expect((await report(pending)).status).toBe(201);
    expect((await report(pending)).status).toBe(201);
    expect((await report(pending)).status).toBe(429);
  });
});
