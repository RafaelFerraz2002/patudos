import { AUTH_ERROR_CODES, type AuthTokens, authTokensSchema } from '@patudos/shared';
import { z } from 'zod';
import { useSession } from '@/auth/session-store';
import { ApiClientError, apiFetch, type ApiRequestOptions } from './client';

const refreshResponseSchema = z.object({ tokens: authTokensSchema });

/**
 * The only answers that mean the refresh token itself is dead: 401 (`INVALID_REFRESH_TOKEN`,
 * revoked family) and 403 (`ACCOUNT_SUSPENDED`). Everything else is treated as transient.
 */
const SESSION_DEAD_STATUSES = new Set([401, 403]);

let refreshing: Promise<AuthTokens | null> | null = null;

/** Single-flight refresh: concurrent 401s share one refresh call. */
export async function refreshTokens(): Promise<AuthTokens | null> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const current = useSession.getState().tokens;
    if (!current) return null;
    try {
      const res = await apiFetch('/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: current.refreshToken },
        schema: refreshResponseSchema,
      });
      await useSession.getState().setTokens(res.tokens);
      return res.tokens;
    } catch (err) {
      // Only 401/403 end the session. Network blips, timeouts (408), rate limits (429, e.g.
      // many users behind one CGNAT IP), 5xx and unexpected 4xx keep it: the next 401 retries
      // the refresh, and the API reissues tokens for a retried refresh (PLAN.md decision 42).
      if (err instanceof ApiClientError && SESSION_DEAD_STATUSES.has(err.statusCode)) {
        await useSession.getState().signOut();
      }
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * apiFetch with the current access token attached. On a 401 that is not an auth code it
 * refreshes once and retries;
 * if the refresh is rejected the session is cleared and the original error is rethrown.
 */
export async function authedFetch<T = void>(
  path: string,
  options: ApiRequestOptions<T> = {},
): Promise<T> {
  const tokens = useSession.getState().tokens;
  if (!tokens) {
    throw new ApiClientError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Not signed in' });
  }
  try {
    return await apiFetch(path, { ...options, token: tokens.accessToken });
  } catch (err) {
    if (!(err instanceof ApiClientError) || err.statusCode !== 401) throw err;
    // An auth code (WRONG_PASSWORD, GOOGLE_ACCOUNT_MISMATCH, INVALID_GOOGLE_TOKEN) is the
    // request's own answer, not an expired access token: never resent (decision 268).
    if (Object.hasOwn(AUTH_ERROR_CODES, err.code)) throw err;
    const fresh = await refreshTokens();
    if (!fresh) throw err;
    return apiFetch(path, { ...options, token: fresh.accessToken });
  }
}
