import { z } from 'zod';
import { LOCALES } from '../enums.js';
import { LEGAL_VERSIONS } from '../legal.js';

export const emailSchema = z
  .email()
  .max(254)
  .transform((v) => v.trim().toLowerCase());
export const passwordSchema = z.string().min(8, 'min8').max(128);
export const displayNameSchema = z.string().trim().min(2).max(60);
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{9,20}$/, 'phone')
  .transform((v) => v.replace(/\s+/g, ''));

export const registerBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  locale: z.enum(LOCALES).optional(),
  /** The terms/privacy version shown at registration (decision 186); any of LEGAL_VERSIONS. */
  termsVersion: z.enum(LEGAL_VERSIONS),
});
export type RegisterBody = z.infer<typeof registerBodySchema>;

export const loginBodySchema = z.object({ email: emailSchema, password: z.string().min(1) });
export type LoginBody = z.infer<typeof loginBodySchema>;

export const refreshBodySchema = z.object({ refreshToken: z.string().min(20) });
/** `expoPushToken`: this device, removed from the account on sign-out. */
export const logoutBodySchema = refreshBodySchema.extend({
  expoPushToken: z.string().min(10).max(200).optional(),
});
export type LogoutBody = z.infer<typeof logoutBodySchema>;
export const forgotPasswordBodySchema = z.object({ email: emailSchema });
export const resetPasswordBodySchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/, 'code'),
  newPassword: passwordSchema,
});
export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;

export const authTokensSchema = z.object({
  accessToken: z.string(),
  /** Seconds until the access token expires. */
  accessExpiresIn: z.number().int(),
  refreshToken: z.string(),
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

/** How an account can sign in (decision 244): with a password, with Google, or both. */
export const AUTH_METHODS = ['PASSWORD', 'GOOGLE'] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

/** A Google ID token as the app sends it (a JWT; Google's are ~1 KB). */
export const googleIdTokenSchema = z.string().min(20).max(4096);

/**
 * `POST /auth/google` (decisions 233–254). `termsVersion` is required only to create an account
 * (422 TERMS_REQUIRED without it) and ignored for an existing one.
 */
export const googleSignInBodySchema = z.object({
  idToken: googleIdTokenSchema,
  termsVersion: z.enum(LEGAL_VERSIONS).optional(),
  locale: z.enum(LOCALES).optional(),
  /** Name typed on the register form; only for a new account (else the Google name, decision 267). */
  displayName: displayNameSchema.optional(),
});
export type GoogleSignInBody = z.infer<typeof googleSignInBodySchema>;

/** `GET /auth/providers`: which optional sign-in methods this server has turned on (decision 234). */
export const authProvidersSchema = z.object({ google: z.boolean() });
export type AuthProviders = z.infer<typeof authProvidersSchema>;

/**
 * `DELETE /me`: exactly one of the password or a Google ID token of the linked Google account
 * (decision 243).
 */
export const deleteMeBodySchema = z.union([
  z.object({ password: z.string().min(1) }).strict(),
  z.object({ googleIdToken: googleIdTokenSchema }).strict(),
]);
export type DeleteMeBody = z.infer<typeof deleteMeBodySchema>;

export const AUTH_ERROR_CODES = {
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  INVALID_RESET_CODE: 'INVALID_RESET_CODE',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  WRONG_PASSWORD: 'WRONG_PASSWORD',
  /** 404: GOOGLE_OAUTH_CLIENT_IDS is empty on this server. */
  GOOGLE_SIGN_IN_DISABLED: 'GOOGLE_SIGN_IN_DISABLED',
  /** 401: bad signature, audience, issuer, expiry or format, or no `sub`/`email`. */
  INVALID_GOOGLE_TOKEN: 'INVALID_GOOGLE_TOKEN',
  /** 422: a new account without `termsVersion`; the app shows the terms and repeats. */
  TERMS_REQUIRED: 'TERMS_REQUIRED',
  /** 409: an account has this email and Google is not authoritative for it (decision 237). */
  GOOGLE_LINK_REQUIRES_PASSWORD: 'GOOGLE_LINK_REQUIRES_PASSWORD',
  /** 403: a new account whose Google email is not verified (decision 238). */
  GOOGLE_EMAIL_UNVERIFIED: 'GOOGLE_EMAIL_UNVERIFIED',
  /** 409: the account with this email is linked to another Google account (decision 239). */
  GOOGLE_ACCOUNT_CONFLICT: 'GOOGLE_ACCOUNT_CONFLICT',
  /** 401: DELETE /me with a token of a Google account that is not the linked one (decision 243). */
  GOOGLE_ACCOUNT_MISMATCH: 'GOOGLE_ACCOUNT_MISMATCH',
} as const;
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[keyof typeof AUTH_ERROR_CODES];
