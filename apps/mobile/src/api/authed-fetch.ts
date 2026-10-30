import { type AuthTokens, authTokensSchema } from '@patudos/shared';
import { z } from 'zod';
import { useSession } from '@/auth/session-store';
import { ApiClientError, apiFetch, type ApiRequestOptions } from './client';

const refreshResponseSchema = z.object({ tokens: authTokensSchema });

const TRANSIENT_STATUSES = new Set([408, 429]);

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
      // Network blips, timeouts (408) and rate limits (429, e.g. many users behind one CGNAT
      // IP) keep the session; any other rejection of the refresh means the session is dead.
      if (
        err instanceof ApiClientError &&
        err.statusCode >= 400 &&
        err.statusCode < 500 &&
        !TRANSIENT_STATUSES.has(err.statusCode)
      ) {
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
 * apiFetch with the current access token attached. On 401 it refreshes once and retries;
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
    const fresh = await refreshTokens();
    if (!fresh) throw err;
    return apiFetch(path, { ...options, token: fresh.accessToken });
  }
}
