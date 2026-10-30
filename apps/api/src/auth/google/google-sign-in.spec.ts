import { LEGAL_VERSION } from '@patudos/shared';
import { type GoogleClaims } from './google-id-token.verifier.js';
import { decideGoogleSignIn } from './google-sign-in.js';

const claims = (overrides: Partial<GoogleClaims> = {}): GoogleClaims => ({
  sub: 'sub-a',
  email: 'ana@gmail.com',
  emailVerified: true,
  hostedDomain: null,
  name: 'Ana',
  ...overrides,
});

describe('decideGoogleSignIn', () => {
  it('signs in the user of an existing identity, whatever the email says', () => {
    expect(
      decideGoogleSignIn({
        claims: claims({ email: 'other@empresa.pt', emailVerified: false }),
        byIdentity: { userId: 'u1' },
        byEmail: { userId: 'u2', googleSubject: null },
        termsVersion: undefined,
      }),
    ).toEqual({ kind: 'login', userId: 'u1' });
  });

  it('links an account with the same email when Google is authoritative', () => {
    expect(
      decideGoogleSignIn({
        claims: claims(),
        byIdentity: null,
        byEmail: { userId: 'u2', googleSubject: null },
        termsVersion: undefined,
      }),
    ).toEqual({ kind: 'link', userId: 'u2' });
    expect(
      decideGoogleSignIn({
        claims: claims({ email: 'ana@empresa.pt', hostedDomain: 'empresa.pt' }),
        byIdentity: null,
        byEmail: { userId: 'u2', googleSubject: null },
        termsVersion: undefined,
      }),
    ).toEqual({ kind: 'link', userId: 'u2' });
  });

  it('asks for the password when Google is not authoritative for the email', () => {
    for (const c of [
      claims({ emailVerified: false }),
      claims({ email: 'ana@empresa.pt' }),
    ]) {
      expect(
        decideGoogleSignIn({
          claims: c,
          byIdentity: null,
          byEmail: { userId: 'u2', googleSubject: null },
          termsVersion: LEGAL_VERSION,
        }),
      ).toEqual({ kind: 'error', code: 'GOOGLE_LINK_REQUIRES_PASSWORD' });
    }
  });

  it('never replaces another Google account (checked before authority)', () => {
    expect(
      decideGoogleSignIn({
        claims: claims({ emailVerified: false }),
        byIdentity: null,
        byEmail: { userId: 'u2', googleSubject: 'sub-b' },
        termsVersion: undefined,
      }),
    ).toEqual({ kind: 'error', code: 'GOOGLE_ACCOUNT_CONFLICT' });
  });

  it('refuses a new account with an unverified email', () => {
    expect(
      decideGoogleSignIn({
        claims: claims({ emailVerified: false }),
        byIdentity: null,
        byEmail: null,
        termsVersion: LEGAL_VERSION,
      }),
    ).toEqual({ kind: 'error', code: 'GOOGLE_EMAIL_UNVERIFIED' });
  });

  it('asks for the terms before creating an account', () => {
    expect(
      decideGoogleSignIn({
        claims: claims(),
        byIdentity: null,
        byEmail: null,
        termsVersion: undefined,
      }),
    ).toEqual({ kind: 'error', code: 'TERMS_REQUIRED' });
  });

  it('creates an account with the terms, even for a verified non-authoritative email', () => {
    expect(
      decideGoogleSignIn({
        claims: claims({ email: 'ana@empresa.pt' }),
        byIdentity: null,
        byEmail: null,
        termsVersion: LEGAL_VERSION,
      }),
    ).toEqual({ kind: 'create', termsVersion: LEGAL_VERSION });
  });
});
