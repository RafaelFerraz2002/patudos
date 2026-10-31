import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  apiErrorSchema,
  authProvidersSchema,
  authTokensSchema,
  LEGAL_VERSION,
  privateUserSchema,
} from '@patudos/shared';
import request from 'supertest';
import { type GoogleClaims } from '../src/auth/google/google-id-token.verifier.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { createTestApp } from './create-app.js';
import { googleClaims, googleToken, withFakeGoogle } from './fake-google.js';
import {
  createTestOrganization,
  latestMailText,
  makeAdmin,
  registerUser,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers.js';

const gmail = (prefix = 'g') =>
  `${prefix}-${randomUUID().slice(0, 8)}@gmail.com`;

/** `POST /auth/google` with the fake verifier on (decisions 233–254). */
describe('auth: Google sign-in (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  const google = (claims: GoogleClaims, extra: Record<string, unknown> = {}) =>
    http()
      .post('/v1/auth/google')
      .send({ idToken: googleToken(claims), ...extra });

  /** A new Google-only account through the endpoint (200), with its access header. */
  const googleAccount = async (overrides: Partial<GoogleClaims> = {}) => {
    const claims = googleClaims(overrides);
    const res = await google(claims, { termsVersion: LEGAL_VERSION }).expect(
      200,
    );
    return {
      claims,
      user: privateUserSchema.parse(res.body.user),
      tokens: authTokensSchema.parse(res.body.tokens),
      auth: { Authorization: `Bearer ${res.body.tokens.accessToken}` },
    };
  };

  const identities = (where: { userId?: string; subject?: string }) =>
    prisma.authIdentity.findMany({ where });

  beforeAll(async () => {
    app = await createTestApp(withFakeGoogle);
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  it('a new account needs the terms, then is created without a password (1)', async () => {
    const claims = googleClaims({ name: '  Ana   Google ' });
    const missing = await google(claims).expect(422);
    expect(apiErrorSchema.parse(missing.body).code).toBe('TERMS_REQUIRED');
    expect(await prisma.user.count({ where: { email: claims.email } })).toBe(0);

    const res = await google(claims, {
      termsVersion: LEGAL_VERSION,
      locale: 'en',
    }).expect(200);
    const user = privateUserSchema.parse(res.body.user);
    authTokensSchema.parse(res.body.tokens);
    expect(user).toMatchObject({
      email: claims.email,
      displayName: 'Ana Google',
      locale: 'en',
      authMethods: ['GOOGLE'],
      accountType: 'PERSONAL',
      role: 'USER',
    });
    expect(user.avatar).toBeNull();

    const row = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { identities: true },
    });
    expect(row.passwordHash).toBeNull();
    expect(row.termsVersion).toBe(LEGAL_VERSION);
    expect(Math.abs(row.termsAcceptedAt!.getTime() - Date.now())).toBeLessThan(
      60_000,
    );
    expect(
      row.identities.map((i) => ({ provider: i.provider, subject: i.subject })),
    ).toEqual([{ provider: 'GOOGLE', subject: claims.sub }]);

    const me = await http()
      .get('/v1/me')
      .set({ Authorization: `Bearer ${res.body.tokens.accessToken}` })
      .expect(200);
    expect(me.body.id).toBe(user.id);
  });

  it('a new account takes the name typed on the register form over the Google one (267)', async () => {
    const claims = googleClaims({ name: 'Rafael Ferraz Silva' });
    const res = await google(claims, {
      termsVersion: LEGAL_VERSION,
      displayName: '  Rafa ',
    }).expect(200);
    expect(res.body.user.displayName).toBe('Rafa');
    // Ignored for an existing account, like termsVersion.
    const again = await google(claims, { displayName: 'Outro Nome' }).expect(
      200,
    );
    expect(again.body.user.displayName).toBe('Rafa');
    const bad = await google(googleClaims(), {
      termsVersion: LEGAL_VERSION,
      displayName: 'x',
    }).expect(422);
    expect(bad.body.details[0].field).toBe('displayName');
  });

  it('rejects an unknown termsVersion like the registration does (2)', async () => {
    const res = await google(googleClaims(), {
      termsVersion: '1999-01-01',
    }).expect(422);
    const body = apiErrorSchema.parse(res.body);
    expect(body.code).toBe('VALIDATION_ERROR');
    expect((body.details as { field: string }[]).map((d) => d.field)).toEqual([
      'termsVersion',
    ]);
  });

  it('signs in the same identity again, whatever the token email says (3)', async () => {
    const first = await googleAccount();
    const again = await google({
      ...first.claims,
      email: gmail('changed'),
      emailVerified: false,
    }).expect(200);
    expect(again.body.user.id).toBe(first.user.id);
    expect(again.body.user.email).toBe(first.claims.email);
    expect(await identities({ userId: first.user.id })).toHaveLength(1);
  });

  it('links an account with the same Gmail address, case-insensitively (4)', async () => {
    const email = gmail('link');
    const existing = await registerUser(app, { email });
    const claims = googleClaims({
      email: email
        .replace(/^./, (c) => c.toUpperCase())
        .replace('gmail', 'Gmail'),
    });
    const res = await google(claims).expect(200);
    expect(res.body.user.id).toBe(existing.user.id);
    expect(res.body.user.authMethods).toEqual(['GOOGLE']);
    expect(await identities({ userId: existing.user.id })).toHaveLength(1);
  });

  it('linking drops a password Patudos never verified, and every other session (265)', async () => {
    // Pre-account hijacking: someone registered the victim's Gmail with their own password.
    const email = gmail('hijack');
    const squatter = await registerUser(app, { email });
    const pushToken = `ExponentPushToken[e2e-${squatter.user.id.slice(0, 8)}]`;
    await http()
      .post('/v1/me/devices')
      .set(squatter.auth)
      .send({ expoPushToken: pushToken, platform: 'android' })
      .expect(201);
    await http().post('/v1/auth/password/forgot').send({ email }).expect(202);

    const res = await google(googleClaims({ email })).expect(200);
    expect(res.body.user.id).toBe(squatter.user.id);
    expect(res.body.user.authMethods).toEqual(['GOOGLE']);
    authTokensSchema.parse(res.body.tokens);

    const login = await http()
      .post('/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(401);
    expect(login.body.code).toBe('INVALID_CREDENTIALS');
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: squatter.tokens.refreshToken })
      .expect(401);
    expect(
      await prisma.device.count({ where: { userId: squatter.user.id } }),
    ).toBe(0);
    // The squatter's access token ends with the link, so their phone cannot register again
    // right after the purge (decision 269).
    const me = await http().get('/v1/me').set(squatter.auth).expect(401);
    expect(me.body.code).toBe('UNAUTHORIZED');
    await http()
      .post('/v1/me/devices')
      .set(squatter.auth)
      .send({ expoPushToken: pushToken, platform: 'android' })
      .expect(401);
    expect(
      await prisma.device.count({ where: { userId: squatter.user.id } }),
    ).toBe(0);
    await http()
      .get('/v1/me')
      .set({ Authorization: `Bearer ${res.body.tokens.accessToken}` })
      .expect(200);
    expect(
      await prisma.passwordResetCode.count({
        where: { userId: squatter.user.id, usedAt: null },
      }),
    ).toBe(0);
    // The new session works, and the inbox owner is told how to get a password back.
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: res.body.tokens.refreshToken })
      .expect(200);
    await flushBackgroundJobs();
    expect(await latestMailText(email)).toContain('Google');
  });

  it('links a verified Google Workspace address (4)', async () => {
    const email = `ana-${randomUUID().slice(0, 8)}@empresa.pt`;
    const existing = await registerUser(app, { email });
    const res = await google(
      googleClaims({ email, hostedDomain: 'empresa.pt' }),
    ).expect(200);
    expect(res.body.user.id).toBe(existing.user.id);
  });

  it('refuses to link when Google is not authoritative for the email (5)', async () => {
    const unverified = await registerUser(app, { email: gmail('unverified') });
    const a = await google(
      googleClaims({ email: unverified.email, emailVerified: false }),
    ).expect(409);
    expect(a.body.code).toBe('GOOGLE_LINK_REQUIRES_PASSWORD');

    const otherDomain = await registerUser(app, {
      email: `ana-${randomUUID().slice(0, 8)}@empresa.pt`,
    });
    const b = await google(
      googleClaims({ email: otherDomain.email, emailVerified: true }),
      { termsVersion: LEGAL_VERSION },
    ).expect(409);
    expect(b.body.code).toBe('GOOGLE_LINK_REQUIRES_PASSWORD');

    expect(await identities({ userId: unverified.user.id })).toHaveLength(0);
    expect(await identities({ userId: otherDomain.user.id })).toHaveLength(0);
  });

  it('refuses a new account whose Google email is not verified (6)', async () => {
    const claims = googleClaims({ emailVerified: false });
    const res = await google(claims, { termsVersion: LEGAL_VERSION }).expect(
      403,
    );
    expect(res.body.code).toBe('GOOGLE_EMAIL_UNVERIFIED');
    expect(await prisma.user.count({ where: { email: claims.email } })).toBe(0);
  });

  it('never replaces the Google account already linked (7)', async () => {
    const first = await googleAccount();
    const res = await google(
      googleClaims({ email: first.claims.email }),
    ).expect(409);
    expect(res.body.code).toBe('GOOGLE_ACCOUNT_CONFLICT');
    const linked = await identities({ userId: first.user.id });
    expect(linked.map((i) => i.subject)).toEqual([first.claims.sub]);
  });

  it('refuses a suspended account, by identity or by email, and links nothing (8)', async () => {
    const byIdentity = await googleAccount();
    await prisma.user.update({
      where: { id: byIdentity.user.id },
      data: { status: 'SUSPENDED' },
    });
    const a = await google(byIdentity.claims).expect(403);
    expect(a.body.code).toBe('ACCOUNT_SUSPENDED');
    expect(a.body.tokens).toBeUndefined();

    const byEmail = await registerUser(app, { email: gmail('suspended') });
    await prisma.user.update({
      where: { id: byEmail.user.id },
      data: { status: 'SUSPENDED' },
    });
    const b = await google(googleClaims({ email: byEmail.email })).expect(403);
    expect(b.body.code).toBe('ACCOUNT_SUSPENDED');
    expect(await identities({ userId: byEmail.user.id })).toHaveLength(0);
  });

  it('organization and admin accounts link and keep their type and role (9)', async () => {
    const org = await registerUser(app, { email: gmail('org') });
    await createTestOrganization(app, org.auth);
    const orgRes = await google(googleClaims({ email: org.email })).expect(200);
    expect(orgRes.body.user).toMatchObject({
      id: org.user.id,
      accountType: 'ORGANIZATION',
    });

    const admin = await registerUser(app, { email: gmail('admin') });
    await makeAdmin(app, admin.user.id);
    const adminRes = await google(googleClaims({ email: admin.email })).expect(
      200,
    );
    expect(adminRes.body.user).toMatchObject({
      id: admin.user.id,
      role: 'ADMIN',
    });
  });

  it('rejects a bad token with INVALID_GOOGLE_TOKEN and a bad body with 422 (10)', async () => {
    const bad = await http()
      .post('/v1/auth/google')
      .send({ idToken: 'fake.invalid-token-value' })
      .expect(401);
    expect(bad.body).toEqual({
      statusCode: 401,
      code: 'INVALID_GOOGLE_TOKEN',
      message: 'Invalid Google token',
    });
    const noToken = await http().post('/v1/auth/google').send({}).expect(422);
    expect(noToken.body.code).toBe('VALIDATION_ERROR');
    const short = await http()
      .post('/v1/auth/google')
      .send({ idToken: 'x'.repeat(10) })
      .expect(422);
    expect(short.body.details[0].field).toBe('idToken');
  });

  it('GET /auth/providers says Google is on, cacheable (11)', async () => {
    const res = await http().get('/v1/auth/providers').expect(200);
    expect(authProvidersSchema.parse(res.body)).toEqual({ google: true });
    expect(res.headers['cache-control']).toBe('public, max-age=300');
  });

  it('deletes a Google-only account only with its own Google account (12)', async () => {
    const account = await googleAccount();
    const remove = (body: Record<string, unknown>) =>
      http().delete('/v1/me').set(account.auth).send(body);

    const none = await remove({}).expect(422);
    expect(none.body).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: [{ field: 'password', constraints: ['exactlyOne'] }],
    });
    const both = await remove({
      password: 'whatever-1',
      googleIdToken: googleToken(account.claims),
    }).expect(422);
    expect(both.body.code).toBe('VALIDATION_ERROR');
    const password = await remove({ password: 'whatever-1' }).expect(401);
    expect(password.body.code).toBe('WRONG_PASSWORD');
    const other = await remove({
      googleIdToken: googleToken(googleClaims({ email: account.claims.email })),
    }).expect(401);
    expect(other.body.code).toBe('GOOGLE_ACCOUNT_MISMATCH');
    const invalid = await remove({
      googleIdToken: 'fake.invalid-token-value',
    }).expect(401);
    expect(invalid.body.code).toBe('INVALID_GOOGLE_TOKEN');
    await http().get('/v1/me').set(account.auth).expect(200);

    await remove({ googleIdToken: googleToken(account.claims) }).expect(204);
    expect(await prisma.user.count({ where: { id: account.user.id } })).toBe(0);
    expect(await identities({ userId: account.user.id })).toHaveLength(0);
    expect(await identities({ subject: account.claims.sub })).toHaveLength(0);
    await http().get('/v1/me').set(account.auth).expect(401);

    // The same Google account later makes a brand-new account (terms again).
    const again = await google(account.claims).expect(422);
    expect(again.body.code).toBe('TERMS_REQUIRED');
    const created = await google(account.claims, {
      termsVersion: LEGAL_VERSION,
    }).expect(200);
    expect(created.body.user.id).not.toBe(account.user.id);
  });

  it('an account with both methods deletes with either (13)', async () => {
    // Both methods = a Google account that later set a password by "forgot password" (15):
    // linking drops a password set before (265).
    const withBoth = async () => {
      const account = await googleAccount();
      const email = account.claims.email;
      await http().post('/v1/auth/password/forgot').send({ email }).expect(202);
      const code = /\b(\d{6})\b/.exec(await latestMailText(email))?.[1];
      await http()
        .post('/v1/auth/password/reset')
        .send({ email, code, newPassword: TEST_PASSWORD })
        .expect(204);
      const login = await http()
        .post('/v1/auth/login')
        .send({ email, password: TEST_PASSWORD })
        .expect(200);
      expect(login.body.user.authMethods).toEqual(['PASSWORD', 'GOOGLE']);
      return {
        claims: account.claims,
        userId: account.user.id,
        auth: { Authorization: `Bearer ${login.body.tokens.accessToken}` },
      };
    };

    const a = await withBoth();
    await http()
      .delete('/v1/me')
      .set(a.auth)
      .send({ password: TEST_PASSWORD })
      .expect(204);
    expect(await identities({ subject: a.claims.sub })).toHaveLength(0);

    const b = await withBoth();
    await http()
      .delete('/v1/me')
      .set(b.auth)
      .send({ googleIdToken: googleToken(b.claims) })
      .expect(204);
    expect(await prisma.user.count({ where: { id: b.userId } })).toBe(0);
  });

  it('a Google-only account answers a password login like an unknown email (14)', async () => {
    const account = await googleAccount();
    const noHash = await http()
      .post('/v1/auth/login')
      .send({ email: account.claims.email, password: 'any-password-1' })
      .expect(401);
    const unknown = await http()
      .post('/v1/auth/login')
      .send({ email: uniqueEmail(), password: 'any-password-1' })
      .expect(401);
    expect(noHash.body).toEqual(unknown.body);
  });

  it('a Google-only account can set a password with "forgot password" (15)', async () => {
    const account = await googleAccount();
    const email = account.claims.email;
    await http().post('/v1/auth/password/forgot').send({ email }).expect(202);
    const code = /\b(\d{6})\b/.exec(await latestMailText(email))?.[1];
    expect(code).toBeDefined();
    await http()
      .post('/v1/auth/password/reset')
      .send({ email, code, newPassword: 'brand-new-password' })
      .expect(204);
    const login = await http()
      .post('/v1/auth/login')
      .send({ email, password: 'brand-new-password' })
      .expect(200);
    expect(login.body.user.authMethods).toEqual(['PASSWORD', 'GOOGLE']);
    const me = await http()
      .get('/v1/me')
      .set({ Authorization: `Bearer ${login.body.tokens.accessToken}` })
      .expect(200);
    expect(me.body.authMethods).toEqual(['PASSWORD', 'GOOGLE']);
  });

  it('refreshes a Google session like any other (16)', async () => {
    const account = await googleAccount();
    const res = await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: account.tokens.refreshToken })
      .expect(200);
    expect(res.body.user.authMethods).toEqual(['GOOGLE']);
  });

  it('exports the linked Google account with its sub and no token (17)', async () => {
    const account = await googleAccount();
    const res = await http().get('/v1/me/export').set(account.auth).expect(200);
    expect(res.body.user.linkedAccounts).toEqual([
      {
        provider: 'GOOGLE',
        subject: account.claims.sub,
        createdAt: expect.any(String),
      },
    ]);
    const json = JSON.stringify(res.body);
    expect(json).not.toContain('idToken');
    expect(json).not.toMatch(/"token"/);
    expect(json).not.toContain(googleToken(account.claims));
  });
});
