import type { AuthTokens, PrivateUser } from '@patudos/shared';
import { apiFetch } from '@/api/client';
import { signOutOfGoogle } from '@/features/auth/google';
import { getRegisteredPushToken, setRegisteredPushToken } from '@/notifications/push-token';
import { useSession } from './session-store';
import { tokenStorage } from './token-storage';
import { userStorage } from './user-storage';

jest.mock('./token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('./user-storage', () => ({
  userStorage: { get: jest.fn(), set: jest.fn(async () => {}), clear: jest.fn(async () => {}) },
}));
jest.mock('@/api/client', () => ({ apiFetch: jest.fn() }));
jest.mock('@/features/auth/google', () => ({ signOutOfGoogle: jest.fn(async () => {}) }));

const storage = tokenStorage as jest.Mocked<typeof tokenStorage>;
const users = userStorage as jest.Mocked<typeof userStorage>;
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
  accountType: 'PERSONAL',
  healthReminders: true,
  authMethods: ['PASSWORD'],
  org: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  setRegisteredPushToken(null);
  useSession.setState({ status: 'loading', tokens: null, user: null });
});

describe('session store', () => {
  it('hydrates to signedIn with the stored user when tokens are stored', async () => {
    storage.get.mockResolvedValue(tokens);
    users.get.mockResolvedValue(user);
    await useSession.getState().hydrate();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', tokens, user });
  });

  it('hydrates without a user when only the tokens survived', async () => {
    storage.get.mockResolvedValue(tokens);
    users.get.mockResolvedValue(null);
    await useSession.getState().hydrate();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', tokens, user: null });
  });

  it('hydrates to signedOut when nothing is stored and ignores a stale user', async () => {
    storage.get.mockResolvedValue(null);
    users.get.mockResolvedValue(user);
    await useSession.getState().hydrate();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', user: null });
  });

  it('signIn persists tokens and the user', async () => {
    await useSession.getState().signIn({ user, tokens });
    expect(storage.set).toHaveBeenCalledWith(tokens);
    expect(users.set).toHaveBeenCalledWith(user);
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', user, tokens });
  });

  it('setUser persists the fresh profile, and clears it when set to null', async () => {
    useSession.setState({ status: 'signedIn', tokens, user });
    const renamed = { ...user, displayName: 'Ana Silva' };
    useSession.getState().setUser(renamed);
    expect(useSession.getState().user).toEqual(renamed);
    expect(users.set).toHaveBeenCalledWith(renamed);

    useSession.getState().setUser(null);
    expect(users.clear).toHaveBeenCalled();
  });

  it('setUser after sign-out (a late profile fetch) neither stores nor persists the user', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    useSession.getState().setUser(user);
    expect(useSession.getState().user).toBeNull();
    expect(users.set).not.toHaveBeenCalled();
  });

  it('signOut clears local state first and revokes the refresh token best-effort', async () => {
    apiFetchMock.mockRejectedValue(new Error('offline'));
    await useSession.getState().signIn({ user, tokens });
    await useSession.getState().signOut();
    expect(storage.clear).toHaveBeenCalled();
    expect(users.clear).toHaveBeenCalled();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', user: null, tokens: null });
    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it("signOut sends this device's push token with the logout, then forgets it", async () => {
    apiFetchMock.mockResolvedValue(undefined);
    await useSession.getState().signIn({ user, tokens });
    setRegisteredPushToken('ExponentPushToken[device-1]');
    await useSession.getState().signOut();
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/auth/logout', {
      method: 'POST',
      body: { refreshToken: tokens.refreshToken, expoPushToken: 'ExponentPushToken[device-1]' },
    });
    expect(getRegisteredPushToken()).toBeNull();
  });

  it('signOut without a registered push token sends only the refresh token', async () => {
    apiFetchMock.mockResolvedValue(undefined);
    await useSession.getState().signIn({ user, tokens });
    await useSession.getState().signOut();
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/auth/logout', {
      method: 'POST',
      body: { refreshToken: tokens.refreshToken },
    });
  });

  it('signOut of a password-only account never touches Google', async () => {
    apiFetchMock.mockResolvedValue(undefined);
    jest.mocked(signOutOfGoogle).mockClear();
    await useSession.getState().signIn({ user, tokens });
    await useSession.getState().signOut();
    expect(signOutOfGoogle).not.toHaveBeenCalled();
  });

  it('signOut also signs out of Google, and a Google failure never breaks it', async () => {
    apiFetchMock.mockResolvedValue(undefined);
    jest.mocked(signOutOfGoogle).mockClear();
    jest.mocked(signOutOfGoogle).mockRejectedValueOnce(new Error('play services'));
    await useSession.getState().signIn({ user: { ...user, authMethods: ['GOOGLE'] }, tokens });
    await expect(useSession.getState().signOut()).resolves.toBeUndefined();
    expect(signOutOfGoogle).toHaveBeenCalledTimes(1);
    expect(useSession.getState().status).toBe('signedOut');
  });
});
