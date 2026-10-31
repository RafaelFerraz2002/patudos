import {
  authProvidersSchema,
  type AuthTokens,
  authTokensSchema,
  type DeleteMeBody,
  type GoogleSignInBody,
  type LoginBody,
  type PrivateUser,
  privateUserSchema,
  type RegisterBody,
  type ResetPasswordBody,
  type UpdateMeBody,
} from '@patudos/shared';
import { z } from 'zod';
import { authedFetch } from './authed-fetch';
import { apiFetch } from './client';

export const authResponseSchema = z.object({ user: privateUserSchema, tokens: authTokensSchema });
export type AuthResponse = { user: PrivateUser; tokens: AuthTokens };

export const authApi = {
  register: (body: RegisterBody) =>
    apiFetch('/v1/auth/register', { method: 'POST', body, schema: authResponseSchema }),
  login: (body: LoginBody) =>
    apiFetch('/v1/auth/login', { method: 'POST', body, schema: authResponseSchema }),
  google: (body: GoogleSignInBody) =>
    apiFetch('/v1/auth/google', { method: 'POST', body, schema: authResponseSchema }),
  /** Which optional sign-in methods the server has turned on (decision 234). */
  providers: () => apiFetch('/v1/auth/providers', { schema: authProvidersSchema }),
  forgotPassword: (email: string) =>
    apiFetch('/v1/auth/password/forgot', { method: 'POST', body: { email } }),
  resetPassword: (body: ResetPasswordBody) =>
    apiFetch('/v1/auth/password/reset', { method: 'POST', body }),
};

export const meApi = {
  get: () => authedFetch('/v1/me', { schema: privateUserSchema }),
  update: (body: UpdateMeBody) =>
    authedFetch('/v1/me', { method: 'PATCH', body, schema: privateUserSchema }),
  /** `{ password }` or `{ googleIdToken }` of the linked Google account (decision 243). */
  delete: (body: DeleteMeBody) => authedFetch('/v1/me', { method: 'DELETE', body }),
  /** Raw JSON export (GDPR portability). */
  export: () => authedFetch<Record<string, unknown>>('/v1/me/export'),
};
