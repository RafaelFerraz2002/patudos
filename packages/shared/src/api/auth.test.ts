import { describe, expect, it } from 'vitest';
import { LEGAL_VERSION } from '../legal.js';
import {
  AUTH_ERROR_CODES,
  AUTH_METHODS,
  authProvidersSchema,
  deleteMeBodySchema,
  googleSignInBodySchema,
} from './auth.js';

const idToken = 'x'.repeat(40);

describe('googleSignInBodySchema', () => {
  it('accepts an ID token alone', () => {
    expect(googleSignInBodySchema.parse({ idToken })).toEqual({ idToken });
  });

  it('accepts terms and locale', () => {
    const body = { idToken, termsVersion: LEGAL_VERSION, locale: 'en' };
    expect(googleSignInBodySchema.parse(body)).toEqual(body);
  });

  it('accepts an optional display name for a new account, trimmed (267)', () => {
    expect(googleSignInBodySchema.parse({ idToken, displayName: ' Rafa ' })).toEqual({
      idToken,
      displayName: 'Rafa',
    });
    expect(googleSignInBodySchema.safeParse({ idToken, displayName: 'x' }).success).toBe(false);
  });

  it('rejects a token that is too short or too long', () => {
    expect(googleSignInBodySchema.safeParse({ idToken: 'x'.repeat(19) }).success).toBe(false);
    expect(googleSignInBodySchema.safeParse({ idToken: 'x'.repeat(4097) }).success).toBe(false);
  });

  it('rejects an unknown terms version or locale', () => {
    expect(googleSignInBodySchema.safeParse({ idToken, termsVersion: '1999-01-01' }).success).toBe(
      false,
    );
    expect(googleSignInBodySchema.safeParse({ idToken, locale: 'fr' }).success).toBe(false);
  });
});

describe('deleteMeBodySchema', () => {
  it('accepts a password', () => {
    expect(deleteMeBodySchema.parse({ password: 'secret' })).toEqual({ password: 'secret' });
  });

  it('accepts a Google ID token', () => {
    expect(deleteMeBodySchema.parse({ googleIdToken: idToken })).toEqual({
      googleIdToken: idToken,
    });
  });

  it('rejects both, and neither', () => {
    expect(
      deleteMeBodySchema.safeParse({ password: 'secret', googleIdToken: idToken }).success,
    ).toBe(false);
    expect(deleteMeBodySchema.safeParse({}).success).toBe(false);
  });

  it('rejects an empty password or a short Google token', () => {
    expect(deleteMeBodySchema.safeParse({ password: '' }).success).toBe(false);
    expect(deleteMeBodySchema.safeParse({ googleIdToken: 'short' }).success).toBe(false);
  });
});

describe('auth contracts', () => {
  it('lists the sign-in methods', () => {
    expect(AUTH_METHODS).toEqual(['PASSWORD', 'GOOGLE']);
  });

  it('parses the providers response', () => {
    expect(authProvidersSchema.parse({ google: false })).toEqual({ google: false });
  });

  it('has the Google error codes', () => {
    expect(AUTH_ERROR_CODES).toMatchObject({
      GOOGLE_SIGN_IN_DISABLED: 'GOOGLE_SIGN_IN_DISABLED',
      INVALID_GOOGLE_TOKEN: 'INVALID_GOOGLE_TOKEN',
      TERMS_REQUIRED: 'TERMS_REQUIRED',
      GOOGLE_LINK_REQUIRES_PASSWORD: 'GOOGLE_LINK_REQUIRES_PASSWORD',
      GOOGLE_EMAIL_UNVERIFIED: 'GOOGLE_EMAIL_UNVERIFIED',
      GOOGLE_ACCOUNT_CONFLICT: 'GOOGLE_ACCOUNT_CONFLICT',
      GOOGLE_ACCOUNT_MISMATCH: 'GOOGLE_ACCOUNT_MISMATCH',
    });
  });
});
