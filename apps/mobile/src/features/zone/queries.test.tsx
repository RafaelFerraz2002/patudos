import { type AlertZone, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { notificationsApi } from '@/api/notifications';
import { useSession } from '@/auth/session-store';
import { usePutZone, useZone, zoneKeys, type ZoneResponse, zoneSaveBody } from './queries';

jest.mock('@/api/notifications', () => ({
  notificationsApi: { getZone: jest.fn(), putZone: jest.fn() },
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

const api = notificationsApi as jest.Mocked<typeof notificationsApi>;

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d' } as PrivateUser,
  });
});

describe('useZone', () => {
  it('handles a user without a zone', async () => {
    api.getZone.mockResolvedValue({ zone: null });
    const { result } = await renderHook(() => useZone(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ zone: null });
  });

  it('does not fetch when signed out', async () => {
    useSession.setState({ status: 'signedOut', tokens: null, user: null });
    const { result } = await renderHook(() => useZone(), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(api.getZone).not.toHaveBeenCalled();
  });
});

describe('zoneSaveBody', () => {
  const chosen = { lat: 41.1579, lng: -8.6291 };
  const shown = { lat: 41.1601, lng: -8.6275 };

  it('omits the location when an existing zone was not moved (radius/switch only)', () => {
    expect(
      zoneSaveBody({ hasZone: true, moved: null, shown, radiusM: 10000, enabled: false }),
    ).toEqual({ radiusM: 10000, enabled: false });
  });

  it('sends the point the user chose when the marker was moved', () => {
    expect(
      zoneSaveBody({ hasZone: true, moved: chosen, shown, radiusM: 5000, enabled: true }),
    ).toEqual({ location: chosen, radiusM: 5000, enabled: true });
  });

  it('sends the shown point for a first save', () => {
    expect(
      zoneSaveBody({ hasZone: false, moved: null, shown, radiusM: 5000, enabled: true }),
    ).toEqual({ location: shown, radiusM: 5000, enabled: true });
  });
});

describe('usePutZone', () => {
  it('stores the shifted point the API returns, not the one sent', async () => {
    client.setQueryData<ZoneResponse>(zoneKeys.zone(), { zone: null });
    const saved: AlertZone = {
      location: { lat: 41.1601, lng: -8.6275 },
      radiusM: 5000,
      enabled: true,
      updatedAt: '2026-09-26T10:00:00.000Z',
    };
    api.putZone.mockResolvedValue({ zone: saved });
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => usePutZone(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        location: { lat: 41.1579, lng: -8.6291 },
        radiusM: 5000,
        enabled: true,
      });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.putZone).toHaveBeenCalledWith({
      location: { lat: 41.1579, lng: -8.6291 },
      radiusM: 5000,
      enabled: true,
    });
    expect(client.getQueryData<ZoneResponse>(zoneKeys.zone())).toEqual({ zone: saved });
    expect(invalidate).not.toHaveBeenCalled();
  });
});
