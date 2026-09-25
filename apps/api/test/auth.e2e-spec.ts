import { type INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  authTokensSchema,
  privateUserSchema,
} from '@patudos/shared';
import request from 'supertest';
import { createTestApp } from './create-app.js';
import {
  latestMailText,
  registerUser,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers.js';

describe('auth (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('registers, normalises the email and returns user + tokens', async () => {
    const email = uniqueEmail('ana');
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `  ${email.toUpperCase()} `,
        password: TEST_PASSWORD,
        displayName: ' Ana ',
      })
      .expect(201);
    const user = privateUserSchema.parse(res.body.user);
    authTokensSchema.parse(res.body.tokens);
    expect(user.email).toBe(email);
    expect(user.displayName).toBe('Ana');
    expect(user.locale).toBe('pt-PT');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects duplicate emails with EMAIL_TAKEN and weak input with VALIDATION_ERROR', async () => {
    const { email } = await registerUser(app);
    const dup = await http()
      .post('/v1/auth/register')
      .send({ email, password: TEST_PASSWORD, displayName: 'X Y' })
      .expect(409);
    expect(apiErrorSchema.parse(dup.body).code).toBe('EMAIL_TAKEN');

    const weak = await http()
      .post('/v1/auth/register')
      .send({ email: 'nope', password: 'short', displayName: 'A' })
      .expect(422);
    const body = apiErrorSchema.parse(weak.body);
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(
      (body.details as { field: string }[]).map((d) => d.field).sort(),
    ).toEqual(['displayName', 'email', 'password']);
  });

  it('logs in with the right password and rejects the wrong one with the same generic error', async () => {
    const { email } = await registerUser(app);
    const ok = await http()
      .post('/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    expect(ok.body.user.email).toBe(email);

    const wrong = await http()
      .post('/v1/auth/login')
      .send({ email, password: 'wrong-password' })
      .expect(401);
    const unknown = await http()
      .post('/v1/auth/login')
      .send({ email: uniqueEmail(), password: 'whatever1' })
      .expect(401);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('protects routes: no token → 401, bad token → 401, good token → 200', async () => {
    await http().get('/v1/me').expect(401);
    const bad = await http()
      .get('/v1/me')
      .set('Authorization', 'Bearer not-a-jwt')
      .expect(401);
    expect(bad.body.code).toBe('UNAUTHORIZED');
    const { auth } = await registerUser(app);
    await http().get('/v1/me').set(auth).expect(200);
  });

  it('rotates refresh tokens and revokes the whole family when an old one is reused', async () => {
    const { tokens } = await registerUser(app);

    const first = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(200);
    const second = authTokensSchema.parse(first.body.tokens);
    expect(second.refreshToken).not.toBe(tokens.refreshToken);
    await http()
      .get('/v1/me')
      .set('Authorization', `Bearer ${second.accessToken}`)
      .expect(200);

    // Replay of the already-rotated token → theft suspected → family revoked.
    const replay = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    expect(replay.body.code).toBe('INVALID_REFRESH_TOKEN');
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: second.refreshToken })
      .expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const { tokens } = await registerUser(app);
    await http()
      .post('/v1/auth/logout')
      .send({ refreshToken: tokens.refreshToken })
      .expect(204);
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    // Idempotent.
    await http()
      .post('/v1/auth/logout')
      .send({ refreshToken: tokens.refreshToken })
      .expect(204);
  });

  it('resets the password with the emailed code and invalidates old sessions', async () => {
    const { email, tokens } = await registerUser(app);

    await http().post('/v1/auth/password/forgot').send({ email }).expect(202);
    // Unknown emails get the same answer.
    await http()
      .post('/v1/auth/password/forgot')
      .send({ email: uniqueEmail() })
      .expect(202);

    const text = await latestMailText(email);
    const code = /\b(\d{6})\b/.exec(text)?.[1];
    expect(code).toBeDefined();

    const wrong = await http()
      .post('/v1/auth/password/reset')
      .send({
        email,
        code: code === '000000' ? '000001' : '000000',
        newPassword: 'brand-new-password',
      })
      .expect(400);
    expect(wrong.body.code).toBe('INVALID_RESET_CODE');

    await http()
      .post('/v1/auth/password/reset')
      .send({ email, code, newPassword: 'brand-new-password' })
      .expect(204);
    // Code is single-use.
    await http()
      .post('/v1/auth/password/reset')
      .send({ email, code, newPassword: 'another-password1' })
      .expect(400);

    await http()
      .post('/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(401);
    await http()
      .post('/v1/auth/login')
      .send({ email, password: 'brand-new-password' })
      .expect(200);
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
  });
});
