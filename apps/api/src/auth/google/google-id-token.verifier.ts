import { HttpStatus, Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AUTH_ERROR_CODES } from '@patudos/shared';
import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../../common/errors/app-error.js';
import { type Env } from '../../config/env.js';

/** What the API reads from a verified Google ID token (decision 233). No picture: never imported. */
export interface GoogleClaims {
  /** Stable Google account id: the key of the link (`AuthIdentity.subject`). */
  sub: string;
  /** Trimmed and lower-cased, like `normalizeEmail`. */
  email: string;
  /** `email_verified === true`; absent → false. */
  emailVerified: boolean;
  /** `hd` (Google Workspace domain); used by isGoogleEmailAuthoritative, never stored. */
  hostedDomain: string | null;
  name: string | null;
}

export interface GoogleIdTokenVerifier {
  /** Throws AppError 401 INVALID_GOOGLE_TOKEN for any token that does not pass. */
  verify(idToken: string): Promise<GoogleClaims>;
}

/**
 * Injection token of the verifier, typed `GoogleIdTokenVerifier | null`: null when
 * GOOGLE_OAUTH_CLIENT_IDS is empty (Google sign-in off). The e2e suite overrides it with
 * `FakeGoogleVerifier` (test/fake-google.ts).
 */
export const GOOGLE_ID_TOKEN_VERIFIER = Symbol('GOOGLE_ID_TOKEN_VERIFIER');

/** Google ID tokens come only from these issuers (the library also allows its universe domain). */
export const GOOGLE_ISSUERS = [
  'accounts.google.com',
  'https://accounts.google.com',
];

/** Always the same message: some library errors contain the token itself (decision 236). */
export function invalidGoogleToken(): AppError {
  return new AppError(
    AUTH_ERROR_CODES.INVALID_GOOGLE_TOKEN,
    HttpStatus.UNAUTHORIZED,
    'Invalid Google token',
  );
}

/**
 * Google's certificates could not be fetched (egress, DNS, outage): the server's problem, not the
 * token's — 503, so the app says "try again" and the filter reports it (review CODE-4).
 */
export function googleCertsUnavailable(): AppError {
  return new AppError(
    'SERVICE_UNAVAILABLE',
    HttpStatus.SERVICE_UNAVAILABLE,
    'Google sign-in is temporarily unavailable',
  );
}

/** Upper bound for the certificate fetch, so a hanging request does not hold the sign-in. */
const GOOGLE_CERTS_TIMEOUT_MS = 5_000;

/**
 * Local verification with google-auth-library: signature against Google's public certificates
 * (fetched from www.googleapis.com and cached by the library), `aud` ∈ the configured client
 * IDs, `iss`, `iat`/`exp`. Nothing about the person is sent to Google.
 */
export class GoogleAuthLibraryVerifier implements GoogleIdTokenVerifier {
  private readonly logger = new Logger(GoogleAuthLibraryVerifier.name);
  private readonly client: OAuth2Client;

  constructor(private readonly clientIds: string[]) {
    this.client = new OAuth2Client({
      issuers: GOOGLE_ISSUERS,
      transporterOptions: { timeout: GOOGLE_CERTS_TIMEOUT_MS },
    });
  }

  async verify(idToken: string): Promise<GoogleClaims> {
    try {
      // Cached by the library; verifyIdToken below reads the same cache.
      await this.client.getFederatedSignonCertsAsync();
    } catch (err) {
      this.logger.warn(
        `Could not fetch Google certificates (${err instanceof Error ? err.name : 'unknown'})`,
      );
      throw googleCertsUnavailable();
    }
    let payload;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.clientIds,
      });
      payload = ticket.getPayload();
    } catch (err) {
      // Only the error name: the message may carry the token (e.g. "Wrong number of segments").
      this.logger.debug(
        `Google ID token rejected (${err instanceof Error ? err.name : 'unknown'})`,
      );
      throw invalidGoogleToken();
    }
    if (!payload?.sub || !payload.email) throw invalidGoogleToken();
    return {
      sub: payload.sub,
      email: payload.email.trim().toLowerCase(),
      emailVerified: payload.email_verified === true,
      hostedDomain: payload.hd || null,
      name: payload.name || null,
    };
  }
}

/** Decision 233: no client IDs → null, and the Google client is never constructed. */
export function createGoogleVerifier(
  config: ConfigService<Env, true>,
): GoogleIdTokenVerifier | null {
  const clientIds = config.get('GOOGLE_OAUTH_CLIENT_IDS', { infer: true });
  return clientIds.length > 0 ? new GoogleAuthLibraryVerifier(clientIds) : null;
}

export const googleVerifierProvider: Provider = {
  provide: GOOGLE_ID_TOKEN_VERIFIER,
  useFactory: createGoogleVerifier,
  inject: [ConfigService],
};
