import { randomUUID } from 'node:crypto';
import { type TestingModuleBuilder } from '@nestjs/testing';
import {
  GOOGLE_ID_TOKEN_VERIFIER,
  type GoogleClaims,
  type GoogleIdTokenVerifier,
  invalidGoogleToken,
} from '../src/auth/google/google-id-token.verifier.js';

/**
 * Google sign-in without Google (decision 254): a "token" is `fake.<base64url(JSON claims)>`
 * and the fake verifier returns those claims. `fake.invalid`, or anything that does not decode,
 * fails like a bad token. The real verification is unit-tested (google-id-token.verifier.spec).
 */
export class FakeGoogleVerifier implements GoogleIdTokenVerifier {
  async verify(idToken: string): Promise<GoogleClaims> {
    const [prefix, body, ...rest] = idToken.split('.');
    if (prefix !== 'fake' || !body || rest.length > 0)
      throw invalidGoogleToken();
    try {
      const claims = JSON.parse(
        Buffer.from(body, 'base64url').toString('utf8'),
      ) as GoogleClaims;
      if (!claims.sub || !claims.email) throw new Error('incomplete');
      return { ...claims, email: claims.email.trim().toLowerCase() };
    } catch {
      throw invalidGoogleToken();
    }
  }
}

/** Claims of a fresh Google account with a verified Gmail address. */
export function googleClaims(
  overrides: Partial<GoogleClaims> = {},
): GoogleClaims {
  const id = randomUUID().slice(0, 8);
  return {
    sub: `google-${randomUUID()}`,
    email: `google-${id}@gmail.com`,
    emailVerified: true,
    hostedDomain: null,
    name: `Google ${id}`,
    ...overrides,
  };
}

export function googleToken(claims: GoogleClaims): string {
  return `fake.${Buffer.from(JSON.stringify(claims)).toString('base64url')}`;
}

/** `createTestApp(withFakeGoogle)`: Google sign-in on, verified by FakeGoogleVerifier. */
export const withFakeGoogle = (builder: TestingModuleBuilder) =>
  builder
    .overrideProvider(GOOGLE_ID_TOKEN_VERIFIER)
    .useValue(new FakeGoogleVerifier());
