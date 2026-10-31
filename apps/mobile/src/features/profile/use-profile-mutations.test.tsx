import type { AuthTokens, PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { meApi } from '@/api/auth';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';
import { apiFetch, ApiClientError } from '@/api/client';
import { setRegisteredPushToken } from '@/notifications/push-token';
import { dropPhotos } from '@/offline/outbox-photos';
import { useOutbox } from '@/offline/outbox-store';
import { revokeGoogleAccess, signInWithGoogle, signOutOfGoogle } from '@/features/auth/google';
import { REVOKE_GOOGLE_TIMEOUT_MS, useDeleteAccount, useUpdateMe } from './use-profile-mutations';

jest.mock('@/features/auth/google', () => ({
  signInWithGoogle: jest.fn(),
  signOutOfGoogle: jest.fn(async () => {}),
  revokeGoogleAccess: jest.fn(async () => {}),
  googleWebClientId: () => null,
}));

jest.mock('@/api/auth', () => ({
  meApi: { get: jest.fn(), update: jest.fn(), delete: jest.fn(), export: jest.fn() },
}));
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
jest.mock('@/api/client', () => {
  const actual = jest.requireActual('@/api/client');
  return { ...actual, apiFetch: jest.fn().mockResolvedValue(undefined) };
});

jest.mock('@/offline/outbox-photos', () => ({ dropPhotos: jest.fn(), stashPhotos: jest.fn() }));

const api = meApi as jest.Mocked<typeof meApi>;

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

let queryClient: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  useSession.setState({ status: 'signedIn', tokens, user });
});

describe('useUpdateMe', () => {
  it('updates the cache and the session user', async () => {
    const updated = { ...user, displayName: 'Ana Silva', locale: 'en' as const };
    api.update.mockResolvedValue(updated);
    const setQueryData = jest.spyOn(queryClient, 'setQueryData');
    const { result } = await renderHook(() => useUpdateMe(), { wrapper });

    await act(async () => {
      result.current.mutate({ displayName: 'Ana Silva', locale: 'en' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.update).toHaveBeenCalledWith({ displayName: 'Ana Silva', locale: 'en' });
    expect(setQueryData).toHaveBeenCalledWith(meQueryKey, updated);
    expect(useSession.getState().user).toEqual(updated);
  });
});

describe('useDeleteAccount', () => {
  it('signs out and drops cached queries after deleting (even without the layout subscription)', async () => {
    api.delete.mockResolvedValue(undefined);
    queryClient.setQueryDefaults(['animals'], { gcTime: Infinity });
    queryClient.setQueryData(['animals', 'mine'], [{ id: 'a' }]);
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      result.current.mutate({ password: 'secret123' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.delete).toHaveBeenCalledWith({ password: 'secret123' });
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', user: null });
    expect(queryClient.getQueryData(['animals', 'mine'])).toBeUndefined();
  });

  it('drops the offline outbox and its photos and logs out with the push token when the session ends', async () => {
    api.delete.mockResolvedValue(undefined);
    setRegisteredPushToken('ExponentPushToken[device-1]');
    useOutbox.getState().enqueue({
      id: 'k1',
      kind: 'alert',
      userId: user.id,
      body: {
        animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
        lastSeenAt: '2026-09-26T10:00:00.000Z',
        lastSeenLocation: { lat: 41.15, lng: -8.61 },
      },
      photoUris: ['file:///doc/outbox/k1/0-a.jpg'],
    });
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      result.current.mutate({ password: 'secret123' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/auth/logout',
      expect.objectContaining({
        body: expect.objectContaining({ expoPushToken: 'ExponentPushToken[device-1]' }),
      }),
    );
    expect(useOutbox.getState().items).toEqual([]);
    expect(dropPhotos).toHaveBeenCalledWith('k1');
  });

  it('keeps the session when the password is wrong', async () => {
    api.delete.mockRejectedValue(
      new ApiClientError({ statusCode: 401, code: 'WRONG_PASSWORD', message: 'wrong' }),
    );
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      result.current.mutate({ password: 'nope' });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect((result.current.error as ApiClientError).code).toBe('WRONG_PASSWORD');
    expect(useSession.getState().status).toBe('signedIn');
  });

  it('with Google: deletes with the ID token, revokes the Google access, then signs out', async () => {
    useSession.setState({ user: { ...user, authMethods: ['GOOGLE'] } });
    jest
      .mocked(signInWithGoogle)
      .mockResolvedValue({ idToken: 'g'.repeat(40), email: 'a@gmail.com', name: null });
    api.delete.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      result.current.mutate({ google: true });
    });
    await waitFor(() => expect(result.current.data).toBe('deleted'));

    expect(api.delete).toHaveBeenCalledWith({ googleIdToken: 'g'.repeat(40) });
    expect(revokeGoogleAccess).toHaveBeenCalledTimes(1);
    expect(signOutOfGoogle).toHaveBeenCalled();
    expect(useSession.getState().status).toBe('signedOut');
  });

  it('with the password: also revokes the Google access when Google is linked', async () => {
    useSession.setState({ user: { ...user, authMethods: ['PASSWORD', 'GOOGLE'] } });
    api.delete.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });
    await act(async () => {
      result.current.mutate({ password: 'secret123' });
    });
    await waitFor(() => expect(result.current.data).toBe('deleted'));
    expect(revokeGoogleAccess).toHaveBeenCalledTimes(1);
  });

  it('with the password and no Google: never touches Google', async () => {
    api.delete.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });
    await act(async () => {
      result.current.mutate({ password: 'secret123' });
    });
    await waitFor(() => expect(result.current.data).toBe('deleted'));
    expect(revokeGoogleAccess).not.toHaveBeenCalled();
    expect(signOutOfGoogle).not.toHaveBeenCalled();
  });

  it('a revoke that never answers does not keep the deleted account signed in', async () => {
    jest
      .mocked(signInWithGoogle)
      .mockResolvedValue({ idToken: 'g'.repeat(40), email: 'a@gmail.com', name: null });
    jest.mocked(revokeGoogleAccess).mockReturnValueOnce(new Promise(() => {}));
    api.delete.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });
    await act(async () => {
      result.current.mutate({ google: true });
    });
    await waitFor(() => expect(result.current.data).toBe('deleted'), {
      timeout: REVOKE_GOOGLE_TIMEOUT_MS + 2000,
    });
    expect(useSession.getState().status).toBe('signedOut');
  }, 10_000);

  it('with Google: a closed chooser deletes nothing', async () => {
    jest.mocked(signInWithGoogle).mockResolvedValue(null);
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      result.current.mutate({ google: true });
    });
    await waitFor(() => expect(result.current.data).toBe('cancelled'));

    expect(api.delete).not.toHaveBeenCalled();
    expect(revokeGoogleAccess).not.toHaveBeenCalled();
    expect(useSession.getState().status).toBe('signedIn');
  });
});
