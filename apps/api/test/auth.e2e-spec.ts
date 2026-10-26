import { type INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  authTokensSchema,
  privateUserSchema,
} from '@patudos/shared';
import request from 'supertest';
import { hashToken } from '../src/auth/token.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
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
    const prisma = app.get(PrismaService);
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

    // Inside the grace window (REFRESH_REUSE_GRACE_SECONDS) presenting the token that was just
    // rotated is a lost response being retried: 401, but the new branch stays alive.
    const retry = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    expect(retry.body.code).toBe('INVALID_REFRESH_TOKEN');
    const third = authTokensSchema.parse(
      (
        await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: second.refreshToken })
          .expect(200)
      ).body.tokens,
    );

    // Past the window, a replay of a rotated token → theft suspected → family revoked.
    await prisma.refreshToken.update({
      where: { tokenHash: hashToken(second.refreshToken) },
      data: { revokedAt: new Date(Date.now() - 31_000) },
    });
    const replay = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: second.refreshToken })
      .expect(401);
    expect(replay.body.code).toBe('INVALID_REFRESH_TOKEN');
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: third.refreshToken })
      .expect(401);
  });

  it('rotates atomically: two parallel refreshes with the same token → exactly one succeeds', async () => {
    const prisma = app.get(PrismaService);
    const { tokens, user } = await registerUser(app);

    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: tokens.refreshToken }),
      ),
    );
    const ok = results.filter((r) => r.status === 200);
    const rejected = results.filter((r) => r.status === 401);
    expect(ok).toHaveLength(1);
    expect(rejected).toHaveLength(results.length - 1);
    for (const r of rejected) expect(r.body.code).toBe('INVALID_REFRESH_TOKEN');

    // A single live branch: only the winner's token is still usable.
    const live = await prisma.refreshToken.count({
      where: { userId: user.id, revokedAt: null },
    });
    expect(live).toBe(1);
    const winner = authTokensSchema.parse(ok[0]!.body.tokens);
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: winner.refreshToken })
      .expect(200);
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

  it("logout with expoPushToken drops that device when it is the caller's, ignores foreign ones", async () => {
    const prisma = app.get(PrismaService);
    const me = await registerUser(app);
    const other = await registerUser(app);
    const suffix = me.user.id.slice(0, 8);
    const mine = `ExponentPushToken[logout-mine-${suffix}]`;
    const theirs = `ExponentPushToken[logout-theirs-${suffix}]`;
    for (const [auth, token] of [
      [me.auth, mine],
      [other.auth, theirs],
    ] as const) {
      await http()
        .post('/v1/me/devices')
        .set(auth)
        .send({ expoPushToken: token, platform: 'android' })
        .expect(201);
    }

    // Someone else's token is left alone (and the logout still succeeds).
    await http()
      .post('/v1/auth/logout')
      .send({ refreshToken: me.tokens.refreshToken, expoPushToken: theirs })
      .expect(204);
    expect(
      await prisma.device.findUnique({ where: { expoPushToken: theirs } }),
    ).not.toBeNull();

    // After the refresh token was revoked (the forced sign-out path sends it too) the
    // caller's own device still goes, identified by the refresh token's user.
    await http()
      .post('/v1/auth/logout')
      .send({ refreshToken: me.tokens.refreshToken, expoPushToken: mine })
      .expect(204);
    expect(
      await prisma.device.findUnique({ where: { expoPushToken: mine } }),
    ).toBeNull();

    // An unknown refresh token deletes nothing.
    await http()
      .post('/v1/auth/logout')
      .send({ refreshToken: 'x'.repeat(40), expoPushToken: theirs })
      .expect(204);
    expect(
      await prisma.device.findUnique({ where: { expoPushToken: theirs } }),
    ).not.toBeNull();

    await http()
      .post('/v1/auth/logout')
      .send({ refreshToken: other.tokens.refreshToken, expoPushToken: 'short' })
      .expect(422);
  });

  it('reserves each reset attempt before verifying, so parallel guesses cannot exceed 5', async () => {
    const prisma = app.get(PrismaService);
    const { email, user } = await registerUser(app);
    await http().post('/v1/auth/password/forgot').send({ email }).expect(202);
    const code = /\b(\d{6})\b/.exec(await latestMailText(email))?.[1];
    expect(code).toBeDefined();
    const wrong = (i: number) =>
      String((Number(code) + 1 + i) % 1_000_000).padStart(6, '0');

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        http()
          .post('/v1/auth/password/reset')
          .send({ email, code: wrong(i), newPassword: 'brand-new-password' }),
      ),
    );
    for (const r of results) {
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('INVALID_RESET_CODE');
    }
    // Only 5 guesses were checked against the hash; the rest were refused up front.
    const reset = await prisma.passwordResetCode.findFirstOrThrow({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(reset.attempts).toBe(5);
    // Out of attempts: even the right code is refused now.
    await http()
      .post('/v1/auth/password/reset')
      .send({ email, code, newPassword: 'brand-new-password' })
      .expect(400);
  });

  it('accepts the right reset code only once, even with parallel requests', async () => {
    const { email } = await registerUser(app);
    await http().post('/v1/auth/password/forgot').send({ email }).expect(202);
    const code = /\b(\d{6})\b/.exec(await latestMailText(email))?.[1];
    const results = await Promise.all(
      ['first-new-password', 'second-new-password', 'third-new-password'].map(
        (newPassword) =>
          http()
            .post('/v1/auth/password/reset')
            .send({ email, code, newPassword }),
      ),
    );
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(2);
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
