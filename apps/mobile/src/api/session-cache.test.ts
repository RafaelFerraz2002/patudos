import type { AuthTokens } from '@patudos/shared';
import { useSession } from '@/auth/session-store';
import { authedFetch } from './authed-fetch';
import { type QueryClient } from '@tanstack/react-query';
import { createQueryClient } from './query-client';
import { clearCacheOnSignOut } from './session-cache';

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

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

let uninstall: (() => void) | undefined;
let queryClient: QueryClient;
afterEach(() => {
  uninstall?.();
  queryClient.clear();
});

beforeEach(() => {
  fetchMock.mockReset();
  useSession.setState({ status: 'signedIn', tokens, user: null });
  queryClient = createQueryClient();
});

describe('clearCacheOnSignOut', () => {
  it('empties the query cache on a forced sign-out (refresh rejected)', async () => {
    uninstall = clearCacheOnSignOut(queryClient);
    queryClient.setQueryData(['animals', 'mine'], [{ id: 'a', microchip: '900000000000001' }]);
    queryClient.setQueryData(['me'], { id: 'user-a' });
    fetchMock
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'UNAUTHORIZED', message: 'expired' }),
      )
      .mockResolvedValueOnce(
        json(401, { statusCode: 401, code: 'INVALID_REFRESH_TOKEN', message: 'nope' }),
      )
      .mockResolvedValue(json(200, {}));

    await expect(authedFetch('/v1/me')).rejects.toMatchObject({ statusCode: 401 });

    expect(useSession.getState().status).toBe('signedOut');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it('empties the query cache on a manual sign-out', async () => {
    uninstall = clearCacheOnSignOut(queryClient);
    queryClient.setQueryData(['conversations'], []);
    fetchMock.mockResolvedValue(json(200, {}));

    await useSession.getState().signOut();

    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it('keeps the cache while the session stays signed in', async () => {
    uninstall = clearCacheOnSignOut(queryClient);
    queryClient.setQueryData(['me'], { id: 'user-a' });

    await useSession
      .getState()
      .setTokens({ ...tokens, accessToken: 'new-access', refreshToken: 's'.repeat(30) });

    expect(queryClient.getQueryData(['me'])).toEqual({ id: 'user-a' });
  });
});
