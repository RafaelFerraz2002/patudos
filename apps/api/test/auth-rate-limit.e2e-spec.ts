import { type INestApplication } from '@nestjs/common';
import { LEGAL_VERSION } from '@patudos/shared';
import request from 'supertest';
import { TEST_PASSWORD, uniqueEmail } from './helpers.js';

// The throttle helpers read their limits when the controller classes are defined, so the low
// limits are set before the application is imported (dynamically, in beforeAll). Vitest gives
// every test file its own module registry, so the other suites keep the e2e limits.
const LIMITS = {
  THROTTLE_AUTH_LIMIT: '3',
  THROTTLE_REFRESH_LIMIT: '5',
  THROTTLE_ACCOUNT_DELETE_LIMIT: '2',
} as const;
const previous = Object.fromEntries(
  Object.keys(LIMITS).map((k) => [k, process.env[k]]),
);
Object.assign(process.env, LIMITS);

describe('auth rate limits (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  /** A visitor of its own (vouched for by the web proxy), so each test gets fresh IP buckets. */
  const visitor = () => ({
    'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 250) + 1}`,
    'x-patudos-proxy-secret': process.env.PROXY_SHARED_SECRET!,
  });

  const register = async (headers: Record<string, string>) => {
    const email = uniqueEmail('limits');
    const res = await http()
      .post('/v1/auth/register')
      .set(headers)
      .send({
        email,
        password: TEST_PASSWORD,
        displayName: 'Limits',
        termsVersion: LEGAL_VERSION,
      })
      .expect(201);
    return {
      email,
      refreshToken: res.body.tokens.refreshToken as string,
      auth: { Authorization: `Bearer ${res.body.tokens.accessToken}` },
    };
  };

  beforeAll(async () => {
    const { createTestApp } = await import('./create-app.js');
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('refresh and logout have their own per-IP limit, above the login one (shared CGNAT IPs)', async () => {
    const ip = visitor();
    const user = await register(ip);

    // More refreshes than THROTTLE_AUTH_LIMIT from one IP still succeed…
    let token = user.refreshToken;
    for (let i = 0; i < 5; i += 1) {
      const res = await http()
        .post('/v1/auth/refresh')
        .set(ip)
        .send({ refreshToken: token })
        .expect(200);
      token = res.body.tokens.refreshToken;
    }
    // …up to THROTTLE_REFRESH_LIMIT.
    const limited = await http()
      .post('/v1/auth/refresh')
      .set(ip)
      .send({ refreshToken: token });
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');

    for (let i = 0; i < 5; i += 1)
      await http()
        .post('/v1/auth/logout')
        .set(ip)
        .send({ refreshToken: token })
        .expect(204);
    await http()
      .post('/v1/auth/logout')
      .set(ip)
      .send({ refreshToken: token })
      .expect(429);

    // Login keeps the stricter AuthThrottle.
    const login = () =>
      http()
        .post('/v1/auth/login')
        .set(ip)
        .send({ email: user.email, password: 'wrong-password-123' });
    for (let i = 0; i < 3; i += 1) expect((await login()).status).toBe(401);
    expect((await login()).status).toBe(429);
  });

  it('POST /auth/google has the AuthThrottle limit per IP (with Google off too)', async () => {
    const ip = visitor();
    const google = () =>
      http()
        .post('/v1/auth/google')
        .set(ip)
        .send({ idToken: 'x'.repeat(40) });
    for (let i = 0; i < 3; i += 1) expect((await google()).status).toBe(404);
    const limited = await google();
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');
  });

  it('DELETE /me is limited per user (THROTTLE_ACCOUNT_DELETE_LIMIT), so it is no password oracle', async () => {
    const user = await register(visitor());
    const other = await register(visitor());
    const remove = (auth: { Authorization: string }, password: string) =>
      http().delete('/v1/me').set(auth).send({ password });

    expect((await remove(user.auth, 'guess-number-1')).status).toBe(401);
    expect((await remove(user.auth, 'guess-number-2')).status).toBe(401);
    const limited = await remove(user.auth, 'guess-number-3');
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');
    // Even the right password is refused until the window passes; nothing was deleted.
    expect((await remove(user.auth, TEST_PASSWORD)).status).toBe(429);
    await http().get('/v1/me').set(user.auth).expect(200);

    // The bucket is per user: someone else is unaffected.
    expect((await remove(other.auth, 'guess-number-1')).status).toBe(401);
    expect((await remove(other.auth, TEST_PASSWORD)).status).toBe(204);
  });
});
