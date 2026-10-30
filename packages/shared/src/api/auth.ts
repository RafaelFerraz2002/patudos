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

export const AUTH_ERROR_CODES = {
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  INVALID_RESET_CODE: 'INVALID_RESET_CODE',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  WRONG_PASSWORD: 'WRONG_PASSWORD',
} as const;
