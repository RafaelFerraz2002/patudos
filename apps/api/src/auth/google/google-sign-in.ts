import {
  AUTH_ERROR_CODES,
  isGoogleEmailAuthoritative,
  type LegalVersion,
} from '@patudos/shared';
import { type GoogleClaims } from './google-id-token.verifier.js';

export type GoogleSignInErrorCode =
  | typeof AUTH_ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT
  | typeof AUTH_ERROR_CODES.GOOGLE_LINK_REQUIRES_PASSWORD
  | typeof AUTH_ERROR_CODES.GOOGLE_EMAIL_UNVERIFIED
  | typeof AUTH_ERROR_CODES.TERMS_REQUIRED;

export type GoogleSignInDecision =
  | { kind: 'login'; userId: string }
  | { kind: 'link'; userId: string }
  | { kind: 'create'; termsVersion: LegalVersion }
  | { kind: 'error'; code: GoogleSignInErrorCode };

export interface GoogleSignInInput {
  claims: GoogleClaims;
  /** The user of `AuthIdentity(GOOGLE, claims.sub)`, if any. */
  byIdentity: { userId: string } | null;
  /** The user with `claims.email` (case-insensitive), with their Google `sub` if already linked. */
  byEmail: { userId: string; googleSubject: string | null } | null;
  termsVersion: LegalVersion | undefined;
}

/**
 * Steps 3–5 of decision 240, pure (no Prisma, no account status — the service checks
 * SUSPENDED before signing in or writing a link): an existing identity signs in; else an
 * account with the email links only when it has no other Google account (239) and Google is
 * authoritative for the email (237); else a new account needs a verified email (238) and the
 * terms (TERMS_REQUIRED, so the app shows them and repeats).
 */
export function decideGoogleSignIn(
  input: GoogleSignInInput,
): GoogleSignInDecision {
  const { claims, byIdentity, byEmail, termsVersion } = input;
  if (byIdentity) return { kind: 'login', userId: byIdentity.userId };

  if (byEmail) {
    if (byEmail.googleSubject !== null && byEmail.googleSubject !== claims.sub)
      return { kind: 'error', code: AUTH_ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT };
    if (!isGoogleEmailAuthoritative(claims))
      return {
        kind: 'error',
        code: AUTH_ERROR_CODES.GOOGLE_LINK_REQUIRES_PASSWORD,
      };
    return { kind: 'link', userId: byEmail.userId };
  }

  if (!claims.emailVerified)
    return { kind: 'error', code: AUTH_ERROR_CODES.GOOGLE_EMAIL_UNVERIFIED };
  if (!termsVersion)
    return { kind: 'error', code: AUTH_ERROR_CODES.TERMS_REQUIRED };
  return { kind: 'create', termsVersion };
}
