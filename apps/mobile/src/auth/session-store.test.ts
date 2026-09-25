import type { AuthTokens, PrivateUser } from '@patudos/shared';
import { apiFetch } from '@/api/client';
import { useSession } from './session-store';
import { tokenStorage } from './token-storage';

jest.mock('./token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('@/api/client', () => ({ apiFetch: jest.fn() }));

const storage = tokenStorage as jest.Mocked<typeof tokenStorage>;
const apiFetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

const tokens: AuthTokens = { accessToken: 'a', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) };
const user: PrivateUser = {
  id: '5f2b4d4e-0d8b-4f3c-9a2b-1c2d3e4f5a6b',
  displayName: 'Ana',
  avatar: null,
  createdAt: '2026-09-25T00:00:00.000Z',
  email: 'ana@example.com',
  phone: null,
  locale: 'pt-PT',
  role: 'USER',
};

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ status: 'loading', tokens: null, user: null });
});

describe('session store', () => {
  it('hydrates to signedIn when tokens are stored', async () => {
    storage.get.mockResolvedValue(tokens);
    await useSession.getState().hydrate();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', tokens });
  });

  it('hydrates to signedOut when nothing is stored', async () => {
    storage.get.mockResolvedValue(null);
    await useSession.getState().hydrate();
    expect(useSession.getState().status).toBe('signedOut');
  });

  it('signIn persists tokens and keeps the user', async () => {
    await useSession.getState().signIn({ user, tokens });
    expect(storage.set).toHaveBeenCalledWith(tokens);
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', user, tokens });
  });

  it('signOut clears local state first and revokes the refresh token best-effort', async () => {
    apiFetchMock.mockRejectedValue(new Error('offline'));
    await useSession.getState().signIn({ user, tokens });
    await useSession.getState().signOut();
    expect(storage.clear).toHaveBeenCalled();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', user: null, tokens: null });
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
