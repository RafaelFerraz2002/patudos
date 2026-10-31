import { createSign, generateKeyPairSync } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../../common/errors/app-error.js';
import { GoogleAuthLibraryVerifier } from './google-id-token.verifier.js';

/**
 * The real google-auth-library verification (signature, aud, iss, exp) without the network:
 * the Google certificates are replaced by a key pair made here, and any fetch fails the test.
 */
const WEB_CLIENT = '1234567890-webclient.apps.googleusercontent.com';
const IOS_CLIENT = '1234567890-iosclient.apps.googleusercontent.com';
const KID = 'test-kid';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = keys.publicKey
  .export({ type: 'spki', format: 'pem' })
  .toString();

const b64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

function signJwt(
  payload: Record<string, unknown>,
  privateKey = keys.privateKey,
  header: Record<string, unknown> = { alg: 'RS256', typ: 'JWT', kid: KID },
): string {
  const signed = `${b64url(header)}.${b64url(payload)}`;
  const signature = createSign('RSA-SHA256')
    .update(signed)
    .sign(privateKey)
    .toString('base64url');
  return `${signed}.${signature}`;
}

function claims(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: 'https://accounts.google.com',
    aud: WEB_CLIENT,
    azp: '1234567890-android.apps.googleusercontent.com',
    sub: '109876543210987654321',
    email: 'Ana.Silva@Gmail.com',
    email_verified: true,
    name: 'Ana Silva',
    picture: 'https://lh3.googleusercontent.com/a/photo',
    iat: now - 10,
    exp: now + 3600,
    ...overrides,
  };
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

function expectInvalid(err: AppError) {
  expect(err.getStatus()).toBe(401);
  expect(err.code).toBe('INVALID_GOOGLE_TOKEN');
  expect(err.message).toBe('Invalid Google token');
}

describe('GoogleAuthLibraryVerifier', () => {
  const verifier = new GoogleAuthLibraryVerifier([WEB_CLIENT, IOS_CLIENT]);

  beforeEach(() => {
    vi.stubGlobal('fetch', () => {
      throw new Error('no network in unit tests');
    });
    vi.spyOn(
      OAuth2Client.prototype,
      'getFederatedSignonCertsAsync',
    ).mockResolvedValue({
      certs: { [KID]: publicPem },
      format: 'PEM' as never,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('maps a valid token to normalized claims (no picture)', async () => {
    const result = await verifier.verify(signJwt(claims()));
    expect(result).toEqual({
      sub: '109876543210987654321',
      email: 'ana.silva@gmail.com',
      emailVerified: true,
      hostedDomain: null,
      name: 'Ana Silva',
    });
  });

  it('treats a missing email_verified as false and reads hd', async () => {
    const result = await verifier.verify(
      signJwt(
        claims({
          email_verified: undefined,
          hd: 'empresa.pt',
          email: 'ana@empresa.pt',
          name: undefined,
        }),
      ),
    );
    expect(result).toMatchObject({
      emailVerified: false,
      hostedDomain: 'empresa.pt',
      name: null,
    });
  });

  it('accepts the bare accounts.google.com issuer and any configured audience', async () => {
    await expect(
      verifier.verify(
        signJwt(claims({ iss: 'accounts.google.com', aud: IOS_CLIENT })),
      ),
    ).resolves.toMatchObject({ sub: '109876543210987654321' });
  });

  it('rejects a token for another audience', async () => {
    expectInvalid(
      await rejection(
        verifier.verify(
          signJwt(claims({ aud: '999-other.apps.googleusercontent.com' })),
        ),
      ),
    );
  });

  it('rejects another issuer, including googleapis.com', async () => {
    expectInvalid(
      await rejection(
        verifier.verify(signJwt(claims({ iss: 'https://evil.example' }))),
      ),
    );
    expectInvalid(
      await rejection(
        verifier.verify(signJwt(claims({ iss: 'googleapis.com' }))),
      ),
    );
  });

  it('rejects an expired token', async () => {
    const now = Math.floor(Date.now() / 1000);
    expectInvalid(
      await rejection(
        verifier.verify(signJwt(claims({ iat: now - 7200, exp: now - 3600 }))),
      ),
    );
  });

  it('rejects a token signed by another key', async () => {
    expectInvalid(
      await rejection(verifier.verify(signJwt(claims(), otherKeys.privateKey))),
    );
  });

  it('rejects a malformed token without echoing it', async () => {
    const token = 'abc-not-a-jwt-secret-looking-value';
    const err = await rejection(verifier.verify(token));
    expectInvalid(err);
    expect(JSON.stringify(err.getResponse())).not.toContain(token);
    expect(err.message).not.toContain(token);
  });

  it('rejects a token without email or sub', async () => {
    expectInvalid(
      await rejection(verifier.verify(signJwt(claims({ email: undefined })))),
    );
    expectInvalid(
      await rejection(verifier.verify(signJwt(claims({ sub: undefined })))),
    );
  });

  it('answers 503 (not 401) when Google certificates cannot be fetched, without the token', async () => {
    vi.mocked(
      OAuth2Client.prototype.getFederatedSignonCertsAsync,
    ).mockRejectedValue(new Error('getaddrinfo ENOTFOUND www.googleapis.com'));
    const token = signJwt(claims());
    const err = await rejection(verifier.verify(token));
    expect(err.getStatus()).toBe(503);
    expect(err.code).toBe('SERVICE_UNAVAILABLE');
    expect(JSON.stringify(err.getResponse())).not.toContain(token);
  });

  // Fail closed: some old Google endpoints sent the string "true" (review CODE-8).
  it('reads email_verified only as the boolean true', async () => {
    for (const value of ['true', 'false', 1]) {
      const result = await verifier.verify(
        signJwt(claims({ email_verified: value })),
      );
      expect(result.emailVerified).toBe(false);
    }
  });
});
