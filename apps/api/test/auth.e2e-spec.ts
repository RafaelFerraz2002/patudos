import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  apiErrorSchema,
  authTokensSchema,
  LEGAL_VERSION,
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
        termsVersion: LEGAL_VERSION,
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
      .send({
        email,
        password: TEST_PASSWORD,
        displayName: 'X Y',
        termsVersion: LEGAL_VERSION,
      })
      .expect(409);
    expect(apiErrorSchema.parse(dup.body).code).toBe('EMAIL_TAKEN');

    const weak = await http()
      .post('/v1/auth/register')
      .send({
        email: 'nope',
        password: 'short',
        displayName: 'A',
        termsVersion: LEGAL_VERSION,
      })
      .expect(422);
    const body = apiErrorSchema.parse(weak.body);
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(
      (body.details as { field: string }[]).map((d) => d.field).sort(),
    ).toEqual(['displayName', 'email', 'password']);
  });

  it('requires a known termsVersion and records the acceptance (decision 186)', async () => {
    const base = { password: TEST_PASSWORD, displayName: 'Termos' };
    const missing = await http()
      .post('/v1/auth/register')
      .send({ ...base, email: uniqueEmail('terms') })
      .expect(422);
    const missingBody = apiErrorSchema.parse(missing.body);
    expect(missingBody.code).toBe('VALIDATION_ERROR');
    // The ValidationPipe reports class-validator messages (here: IsIn's).
    const isIn = [
      expect.stringContaining('must be one of the following values'),
    ];
    expect(missingBody.details).toEqual([
      { field: 'termsVersion', constraints: isIn },
    ]);

    const unknown = await http()
      .post('/v1/auth/register')
      .send({
        ...base,
        email: uniqueEmail('terms'),
        termsVersion: '1999-01-01',
      })
      .expect(422);
    expect(unknown.body.details).toEqual([
      { field: 'termsVersion', constraints: isIn },
    ]);

    const before = Date.now();
    const email = uniqueEmail('terms');
    const ok = await http()
      .post('/v1/auth/register')
      .send({ ...base, email, termsVersion: LEGAL_VERSION })
      .expect(201);
    expect(ok.body.user.termsVersion).toBeUndefined();
    const row = await app.get(PrismaService).user.findUniqueOrThrow({
      where: { email },
      select: { termsAcceptedAt: true, termsVersion: true },
    });
    expect(row.termsVersion).toBe(LEGAL_VERSION);
    expect(row.termsAcceptedAt!.getTime()).toBeGreaterThanOrEqual(
      before - 1000,
    );
    expect(row.termsAcceptedAt!.getTime()).toBeLessThanOrEqual(
      Date.now() + 1000,
    );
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

  it('an account without a password answers login exactly like an unknown email (decision 242)', async () => {
    const email = uniqueEmail('google-only');
    await app.get(PrismaService).user.create({
      data: { email, passwordHash: null, displayName: 'Só Google' },
    });
    const noHash = await http()
      .post('/v1/auth/login')
      .send({ email, password: 'whatever1' })
      .expect(401);
    const unknown = await http()
      .post('/v1/auth/login')
      .send({ email: uniqueEmail(), password: 'whatever1' })
      .expect(401);
    expect(noHash.body).toEqual(unknown.body);
    expect(noHash.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('without GOOGLE_OAUTH_CLIENT_IDS Google sign-in is off: 404 and providers google:false', async () => {
    const res = await http()
      .post('/v1/auth/google')
      .send({ idToken: 'x'.repeat(40), termsVersion: LEGAL_VERSION })
      .expect(404);
    expect(apiErrorSchema.parse(res.body).code).toBe('GOOGLE_SIGN_IN_DISABLED');
    const providers = await http().get('/v1/auth/providers').expect(200);
    expect(providers.body).toEqual({ google: false });
    expect(providers.headers['cache-control']).toBe('public, max-age=300');
  });

  it('DELETE /me with a Google token while Google is off: 404 and the account stays', async () => {
    const prisma = app.get(PrismaService);
    const email = uniqueEmail('google-only');
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: null,
        displayName: 'Só Google',
        identities: { create: { provider: 'GOOGLE', subject: `sub-${email}` } },
      },
    });
    const { TokenService } = await import('../src/auth/token.service.js');
    const tokens = await app.get(TokenService).issue(user);
    const res = await http()
      .delete('/v1/me')
      .set({ Authorization: `Bearer ${tokens.accessToken}` })
      .send({ googleIdToken: 'x'.repeat(40) })
      .expect(404);
    expect(res.body.code).toBe('GOOGLE_SIGN_IN_DISABLED');
    expect(await prisma.user.count({ where: { id: user.id } })).toBe(1);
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

    // Past the window, a replay of a rotated token → theft suspected → family revoked.
    await prisma.refreshToken.update({
      where: { tokenHash: hashToken(tokens.refreshToken) },
      data: { revokedAt: new Date(Date.now() - 31_000) },
    });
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

  it('a refresh whose response was lost can be retried with the old token inside the grace window', async () => {
    const { tokens } = await registerUser(app);

    // The server rotates T0 → T1, but the response never reaches the app (mobile timeout).
    const lost = authTokensSchema.parse(
      (
        await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: tokens.refreshToken })
          .expect(200)
      ).body.tokens,
    );

    // The app still only has T0 and retries: it gets a usable session back (200, not a 401
    // that would sign it out), on the same family.
    const retried = authTokensSchema.parse(
      (
        await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: tokens.refreshToken })
          .expect(200)
      ).body.tokens,
    );
    expect(retried.refreshToken).not.toBe(lost.refreshToken);
    await http()
      .get('/v1/me')
      .set('Authorization', `Bearer ${retried.accessToken}`)
      .expect(200);

    // A second lost response is recoverable too (the window counts from the first rotation).
    const again = authTokensSchema.parse(
      (
        await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: tokens.refreshToken })
          .expect(200)
      ).body.tokens,
    );
    const next = authTokensSchema.parse(
      (
        await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: again.refreshToken })
          .expect(200)
      ).body.tokens,
    );

    // The replacements nobody received are dead: whoever presents one holds a copy of T0's
    // lineage that the client abandoned → theft → the whole family is revoked.
    const stale = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: lost.refreshToken })
      .expect(401);
    expect(stale.body.code).toBe('INVALID_REFRESH_TOKEN');
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: next.refreshToken })
      .expect(401);
  });

  it('inside the grace window, replaying a token whose replacement was already used revokes the family', async () => {
    const { tokens } = await registerUser(app);
    const second = authTokensSchema.parse(
      (
        await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: tokens.refreshToken })
          .expect(200)
      ).body.tokens,
    );
    // The client did receive T1 and used it: T0 has no business coming back.
    const third = authTokensSchema.parse(
      (
        await http()
          .post('/v1/auth/refresh')
          .send({ refreshToken: second.refreshToken })
          .expect(200)
      ).body.tokens,
    );
    const replay = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    expect(replay.body.code).toBe('INVALID_REFRESH_TOKEN');
    // Not a lost response (the client moved on): reuse → the live branch dies with the family.
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: third.refreshToken })
      .expect(401);
  });

  it('rotates atomically: parallel refreshes with the same token leave exactly one live token', async () => {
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
    const rejected = results.filter((r) => r.status !== 200);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    for (const r of rejected) {
      expect(r.status).toBe(401);
      expect(r.body.code).toBe('INVALID_REFRESH_TOKEN');
    }

    // A single live branch: requests that arrive after the winner committed fall in the grace
    // window and each replaces the previous unused token, so only one token stays usable.
    const live = await prisma.refreshToken.findMany({
      where: { userId: user.id, revokedAt: null },
      select: { tokenHash: true },
    });
    expect(live).toHaveLength(1);
    const winner = ok
      .map((r) => authTokensSchema.parse(r.body.tokens))
      .find((t) => hashToken(t.refreshToken) === live[0]!.tokenHash);
    expect(winner).toBeDefined();
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: winner!.refreshToken })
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

  it('an access token without the version claim counts as version 0 (decision 269)', async () => {
    // Tokens issued before the claim existed keep working until they expire, unless every
    // session was revoked in the meantime.
    const prisma = app.get(PrismaService);
    const { user } = await registerUser(app);
    const legacy = await app
      .get(JwtService)
      .signAsync({ sub: user.id, role: 'USER' }, { expiresIn: 60 });
    const auth = { Authorization: `Bearer ${legacy}` };
    await http().get('/v1/me').set(auth).expect(200);
    await prisma.user.update({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const res = await http().get('/v1/me').set(auth).expect(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('refuses to rotate a refresh token issued before every session was revoked (269)', async () => {
    // A refresh that commits after "revoke all" scanned the rows leaves a live row behind; its
    // version predates the bump, so it can never be rotated (and its access token is refused).
    const prisma = app.get(PrismaService);
    const { user, tokens } = await registerUser(app);
    await prisma.user.update({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const res = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    expect(res.body.code).toBe('INVALID_REFRESH_TOKEN');
    await http()
      .get('/v1/me')
      .set({ Authorization: `Bearer ${tokens.accessToken}` })
      .expect(401);
  });

  it('resets the password with the emailed code and invalidates old sessions', async () => {
    const prisma = app.get(PrismaService);
    const { user, email, tokens } = await registerUser(app);
    // A phone signed in before the reset (possibly the intruder's) keeps no push device.
    await http()
      .post('/v1/me/devices')
      .set({ Authorization: `Bearer ${tokens.accessToken}` })
      .send({
        expoPushToken: 'ExponentPushToken[e2e-before-reset]',
        platform: 'android',
      })
      .expect(201);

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
    expect(await prisma.device.count({ where: { userId: user.id } })).toBe(0);
    // Code is single-use.
    await http()
      .post('/v1/auth/password/reset')
      .send({ email, code, newPassword: 'another-password1' })
      .expect(400);

    await http()
      .post('/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(401);
    const fresh = await http()
      .post('/v1/auth/login')
      .send({ email, password: 'brand-new-password' })
      .expect(200);
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    // The access token issued before the reset ends now, not when it expires (decision 269).
    const old = { Authorization: `Bearer ${tokens.accessToken}` };
    const me = await http().get('/v1/me').set(old).expect(401);
    expect(me.body.code).toBe('UNAUTHORIZED');
    await http()
      .post('/v1/me/devices')
      .set(old)
      .send({
        expoPushToken: 'ExponentPushToken[e2e-reset]',
        platform: 'android',
      })
      .expect(401);
    await http()
      .get('/v1/me')
      .set({ Authorization: `Bearer ${fresh.body.tokens.accessToken}` })
      .expect(200);
  });
});
