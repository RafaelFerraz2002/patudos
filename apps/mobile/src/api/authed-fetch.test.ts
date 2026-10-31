import type { AuthTokens } from '@patudos/shared';
import { useSession } from '@/auth/session-store';
import { authedFetch } from './authed-fetch';
import { ApiClientError } from './client';

jest.mock('@/auth/user-storage', () => ({
  userStorage: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const tokens: AuthTokens = {
  accessToken: 'old-access',
  accessExpiresIn: 900,
  refreshToken: 'r'.repeat(30),
};
const fresh: AuthTokens = {
  accessToken: 'new-access',
  accessExpiresIn: 900,
  refreshToken: 's'.repeat(30),
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
function authHeader(call: number) {
  const [, init] = fetchMock.mock.calls[call] as [string, RequestInit];
  return (init.headers as Record<string, string>).authorization;
}

beforeEach(() => {
  fetchMock.mockReset();
  useSession.setState({ status: 'signedIn', tokens, user: null });
});

describe('authedFetch', () => {
  it('attaches the access token', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));
    await authedFetch('/v1/me');
    expect(authHeader(0)).toBe('Bearer old-access');
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'expired' }),
      )
      .mockResolvedValueOnce(json(200, { user: {}, tokens: fresh }))
      .mockResolvedValueOnce(json(200, { id: 'me' }));
    const result = await authedFetch<{ id: string }>('/v1/me');
    expect(result).toEqual({ id: 'me' });
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/v1/auth/refresh');
    expect(authHeader(2)).toBe('Bearer new-access');
    expect(useSession.getState().tokens).toEqual(fresh);
  });

  // A 401 with an auth code is the request's own answer (wrong password, other Google account),
  // not an expired token: resending it would count twice against AccountDeleteThrottle (CODE-3).
  it.each(['WRONG_PASSWORD', 'GOOGLE_ACCOUNT_MISMATCH', 'INVALID_GOOGLE_TOKEN'])(
    'never refreshes nor resends on a 401 %s',
    async (code) => {
      fetchMock.mockResolvedValueOnce(json(401, { statusCode: 401, code, message: 'no' }));
      await expect(authedFetch('/v1/me', { method: 'DELETE' })).rejects.toMatchObject({
        statusCode: 401,
        code,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(useSession.getState().tokens).toEqual(tokens);
    },
  );

  it.each([
    [401, 'INVALID_REFRESH_TOKEN'],
    [403, 'ACCOUNT_SUSPENDED'],
  ])('signs out when the refresh answers %i %s', async (status, code) => {
    fetchMock
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'expired' }),
      )
      .mockResolvedValueOnce(json(status, { statusCode: status, code, message: 'nope' }));
    await expect(authedFetch('/v1/me')).rejects.toBeInstanceOf(ApiClientError);
    expect(useSession.getState().status).toBe('signedOut');
    expect(useSession.getState().tokens).toBeNull();
  });

  it('keeps the session when the refresh fails because of the network', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'expired' }),
      )
      .mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(authedFetch('/v1/me')).rejects.toMatchObject({ statusCode: 401 });
    expect(useSession.getState().status).toBe('signedIn');
    expect(useSession.getState().tokens).toEqual(tokens);
  });

  it.each([
    [429, 'RATE_LIMITED'],
    [408, 'HTTP_408'],
    [400, 'BAD_REQUEST'],
    [404, 'NOT_FOUND'],
    [422, 'VALIDATION_ERROR'],
    [500, 'INTERNAL_ERROR'],
    [502, 'HTTP_502'],
    [503, 'HTTP_503'],
  ])('keeps the session when the refresh answers %i %s', async (status, code) => {
    fetchMock
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'expired' }),
      )
      .mockResolvedValueOnce(json(status, { statusCode: status, code, message: 'later' }));
    await expect(authedFetch('/v1/me')).rejects.toMatchObject({ statusCode: 401 });
    expect(useSession.getState().status).toBe('signedIn');
    expect(useSession.getState().tokens).toEqual(tokens);
  });

  it('retries the refresh on the next 401 after a transient failure', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'expired' }),
      )
      .mockResolvedValueOnce(json(503, { statusCode: 503, code: 'HTTP_503', message: 'down' }))
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'expired' }),
      )
      .mockResolvedValueOnce(json(200, { user: {}, tokens: fresh }))
      .mockResolvedValueOnce(json(200, { id: 'me' }));
    await expect(authedFetch('/v1/me')).rejects.toMatchObject({ statusCode: 401 });
    await expect(authedFetch<{ id: string }>('/v1/me')).resolves.toEqual({ id: 'me' });
    expect(fetchMock.mock.calls[3]?.[0]).toContain('/v1/auth/refresh');
    expect(useSession.getState().tokens).toEqual(fresh);
  });

  it('throws UNAUTHORIZED without a network call when signed out', async () => {
    useSession.setState({ status: 'signedOut', tokens: null });
    await expect(authedFetch('/v1/me')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
