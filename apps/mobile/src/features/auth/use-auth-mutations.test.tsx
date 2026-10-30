import { type AuthTokens, LEGAL_VERSION, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { authApi } from '@/api/auth';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';
import { useForgotPassword, useLogin, useRegister, useResetPassword } from './use-auth-mutations';

jest.mock('@/api/auth', () => ({
  authApi: {
    register: jest.fn(),
    login: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
  },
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

const api = authApi as jest.Mocked<typeof authApi>;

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
  useSession.setState({ status: 'signedOut', tokens: null, user: null });
});

describe('useLogin', () => {
  it('signs in and seeds the me cache on success', async () => {
    const setQueryData = jest.spyOn(queryClient, 'setQueryData');
    api.login.mockResolvedValue({ user, tokens });
    const { result } = await renderHook(() => useLogin(), { wrapper });

    await act(async () => {
      result.current.mutate({ email: 'ana@example.com', password: 'secret123' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'secret123' });
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', user, tokens });
    expect(setQueryData).toHaveBeenCalledWith(meQueryKey, user);
  });

  it('exposes the API error and leaves the session signed out', async () => {
    api.login.mockRejectedValue(
      new ApiClientError({ statusCode: 401, code: 'INVALID_CREDENTIALS', message: 'nope' }),
    );
    const { result } = await renderHook(() => useLogin(), { wrapper });

    await act(async () => {
      result.current.mutate({ email: 'ana@example.com', password: 'wrong' });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect((result.current.error as ApiClientError).code).toBe('INVALID_CREDENTIALS');
    expect(useSession.getState().status).toBe('signedOut');
  });
});

describe('useRegister', () => {
  it('registers, signs in and seeds the me cache', async () => {
    const setQueryData = jest.spyOn(queryClient, 'setQueryData');
    api.register.mockResolvedValue({ user, tokens });
    const { result } = await renderHook(() => useRegister(), { wrapper });

    const body = {
      email: 'ana@example.com',
      password: 'secret123',
      displayName: 'Ana',
      termsVersion: LEGAL_VERSION,
    };
    await act(async () => {
      result.current.mutate(body);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.register).toHaveBeenCalledWith(body);
    expect(useSession.getState().status).toBe('signedIn');
    expect(setQueryData).toHaveBeenCalledWith(meQueryKey, user);
  });
});

describe('useForgotPassword / useResetPassword', () => {
  it('forwards the email', async () => {
    api.forgotPassword.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useForgotPassword(), { wrapper });
    await act(async () => {
      result.current.mutate('ana@example.com');
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.forgotPassword).toHaveBeenCalledWith('ana@example.com');
  });

  it('forwards the reset body and surfaces INVALID_RESET_CODE', async () => {
    api.resetPassword.mockRejectedValue(
      new ApiClientError({ statusCode: 400, code: 'INVALID_RESET_CODE', message: 'bad' }),
    );
    const { result } = await renderHook(() => useResetPassword(), { wrapper });
    const body = { email: 'ana@example.com', code: '123456', newPassword: 'secret123' };
    await act(async () => {
      result.current.mutate(body);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.resetPassword).toHaveBeenCalledWith(body);
    expect((result.current.error as ApiClientError).code).toBe('INVALID_RESET_CODE');
  });
});
