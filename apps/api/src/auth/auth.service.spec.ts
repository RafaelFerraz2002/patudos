import { type ConfigService } from '@nestjs/config';
import { LEGAL_VERSION } from '@patudos/shared';
import { flushBackgroundJobs } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { type Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { type MailService } from '../mail/mail.service.js';
import { type PrismaService } from '../prisma/prisma.service.js';
import { type UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';
import {
  type GoogleClaims,
  type GoogleIdTokenVerifier,
  invalidGoogleToken,
} from './google/google-id-token.verifier.js';
import { type PasswordService } from './password.service.js';
import { type TokenService } from './token.service.js';

const USER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const TOKEN = 'google-id-token-for-unit-tests';
const CLAIMS: GoogleClaims = {
  sub: 'sub-a',
  email: 'ana@gmail.com',
  emailVerified: true,
  hostedDomain: null,
  name: 'Ana Silva',
};

const userRow = (overrides: Record<string, unknown> = {}) => ({
  id: USER_ID,
  status: 'ACTIVE',
  identities: [] as { subject: string }[],
  ...overrides,
});

const p2002 = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: {},
  });

function setup(
  verifier: GoogleIdTokenVerifier | null = { verify: async () => CLAIMS },
) {
  const prisma = {
    authIdentity: { findUnique: vi.fn().mockResolvedValue(null) },
    user: {
      findUnique: vi.fn().mockResolvedValue(null),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    passwordResetCode: { updateMany: vi.fn() },
    device: { deleteMany: vi.fn() },
    // Interactive transactions run against the same mocks.
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof prisma) => unknown) => fn(prisma),
  );
  const mail = { sendGoogleLinked: vi.fn(async () => undefined) };
  const users = {
    privateInclude: {},
    toPrivateDto: vi.fn((u: { id: string }) => ({ id: u.id })),
  };
  const tokens = {
    issue: vi.fn(async () => ({ accessToken: 'a' })),
    revokeAllForUser: vi.fn(async () => undefined),
  };
  const config = { get: () => 15 } as unknown as ConfigService<Env, true>;
  const service = new AuthService(
    prisma as unknown as PrismaService,
    users as unknown as UsersService,
    {} as PasswordService,
    tokens as unknown as TokenService,
    mail as unknown as MailService,
    config,
    verifier,
  );
  return { service, prisma, tokens, mail };
}

async function rejection(promise: Promise<unknown>): Promise<AppError> {
  const err = await promise.then(
    () => {
      throw new Error('expected a rejection');
    },
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  return err as AppError;
}

describe('AuthService.signInWithGoogle', () => {
  it('answers 404 GOOGLE_SIGN_IN_DISABLED without a verifier', async () => {
    const { service, prisma } = setup(null);
    const err = await rejection(service.signInWithGoogle({ idToken: TOKEN }));
    expect(err.getStatus()).toBe(404);
    expect(err.code).toBe('GOOGLE_SIGN_IN_DISABLED');
    expect(prisma.authIdentity.findUnique).not.toHaveBeenCalled();
  });

  it('passes the verifier error through and reads nothing', async () => {
    const { service, prisma } = setup({
      verify: async () => {
        throw invalidGoogleToken();
      },
    });
    const err = await rejection(service.signInWithGoogle({ idToken: TOKEN }));
    expect(err.code).toBe('INVALID_GOOGLE_TOKEN');
    expect(prisma.authIdentity.findUnique).not.toHaveBeenCalled();
  });

  it('resolves once more after a unique violation on create and signs in', async () => {
    const { service, prisma, tokens } = setup();
    prisma.user.create.mockRejectedValueOnce(p2002());
    // Second resolution: the other request created the identity in between.
    prisma.authIdentity.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ userId: USER_ID, user: userRow() });
    const res = await service.signInWithGoogle({
      idToken: TOKEN,
      termsVersion: LEGAL_VERSION,
    });
    expect(res.user).toEqual({ id: USER_ID });
    expect(prisma.user.create).toHaveBeenCalledTimes(1);
    expect(tokens.issue).toHaveBeenCalledTimes(1);
  });

  it('does not loop on a second unique violation', async () => {
    const { service, prisma } = setup();
    prisma.user.create.mockRejectedValue(p2002());
    await expect(
      service.signInWithGoogle({ idToken: TOKEN, termsVersion: LEGAL_VERSION }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect(prisma.user.create).toHaveBeenCalledTimes(2);
  });

  it('refuses a suspended account on the link path before writing anything', async () => {
    const { service, prisma, tokens } = setup();
    prisma.user.findUnique.mockResolvedValue(userRow({ status: 'SUSPENDED' }));
    const err = await rejection(service.signInWithGoogle({ idToken: TOKEN }));
    expect(err.getStatus()).toBe(403);
    expect(err.code).toBe('ACCOUNT_SUSPENDED');
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('refuses a suspended account on the identity path without tokens', async () => {
    const { service, prisma, tokens } = setup();
    prisma.authIdentity.findUnique.mockResolvedValue({
      userId: USER_ID,
      user: userRow({ status: 'SUSPENDED' }),
    });
    const err = await rejection(service.signInWithGoogle({ idToken: TOKEN }));
    expect(err.code).toBe('ACCOUNT_SUSPENDED');
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('ignores termsVersion for an existing account', async () => {
    const { service, prisma } = setup();
    prisma.authIdentity.findUnique.mockResolvedValue({
      userId: USER_ID,
      user: userRow(),
    });
    await service.signInWithGoogle({
      idToken: TOKEN,
      termsVersion: LEGAL_VERSION,
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('links dropping the password and other sessions, never touching the terms (265)', async () => {
    const { service, prisma, mail, tokens } = setup();
    prisma.user.findUnique.mockResolvedValue(userRow());
    prisma.user.update.mockResolvedValue(
      userRow({ email: 'ana@gmail.com', locale: 'pt-PT' }),
    );
    await service.signInWithGoogle({
      idToken: TOKEN,
      termsVersion: LEGAL_VERSION,
    });
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: USER_ID },
        data: {
          passwordHash: null,
          identities: { create: { provider: 'GOOGLE', subject: 'sub-a' } },
        },
      }),
    );
    // Every session ends inside the link's transaction, access tokens included (269).
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith(USER_ID, prisma);
    expect(prisma.passwordResetCode.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER_ID, usedAt: null } }),
    );
    expect(prisma.device.deleteMany).toHaveBeenCalledWith({
      where: { userId: USER_ID },
    });
    await flushBackgroundJobs();
    expect(mail.sendGoogleLinked).toHaveBeenCalledWith(
      'ana@gmail.com',
      'pt-PT',
    );
  });

  it('creates an account without a password, with the Google name and the terms', async () => {
    const { service, prisma } = setup({
      verify: async () => ({ ...CLAIMS, name: '  Ana   Maria ' }),
    });
    prisma.user.create.mockResolvedValue(userRow());
    await service.signInWithGoogle({
      idToken: TOKEN,
      termsVersion: LEGAL_VERSION,
      locale: 'en',
    });
    const data = prisma.user.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({
      email: 'ana@gmail.com',
      passwordHash: null,
      displayName: 'Ana Maria',
      locale: 'en',
      termsVersion: LEGAL_VERSION,
      identities: { create: { provider: 'GOOGLE', subject: 'sub-a' } },
    });
    expect(data.termsAcceptedAt).toBeInstanceOf(Date);
  });
});
