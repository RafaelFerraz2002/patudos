import { roundPlacePoint } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { placesApi } from '@/api/places';
import { placesKeys, useNearbyPlaces } from './queries';

jest.mock('@/api/places', () => ({ placesApi: { guidance: jest.fn() } }));
jest.mock('@/auth/user-storage', () => ({
  userStorage: { get: jest.fn(async () => null), set: jest.fn(), clear: jest.fn() },
}));
jest.mock('@/auth/token-storage', () => ({
  tokenStorage: { get: jest.fn(), set: jest.fn(), clear: jest.fn() },
}));

const api = placesApi as jest.Mocked<typeof placesApi>;
let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  api.guidance.mockResolvedValue({ items: [], nextCursor: null });
});

describe('useNearbyPlaces', () => {
  it('keys on the point cut to 3 decimals and asks for that same point', async () => {
    const { result } = await renderHook(() => useNearbyPlaces({ lat: 41.157_94, lng: -8.629_12 }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.guidance).toHaveBeenCalledWith({ lat: 41.158, lng: -8.629 });
    expect(client.getQueryData(['places', 'nearby', '41.158', '-8.629'])).toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it('two points within the same ~110 m share one request', async () => {
    await renderHook(() => useNearbyPlaces({ lat: 41.1581, lng: -8.6291 }), { wrapper });
    await waitFor(() => expect(api.guidance).toHaveBeenCalledTimes(1));
    const { result } = await renderHook(() => useNearbyPlaces({ lat: 41.1579, lng: -8.6289 }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.guidance).toHaveBeenCalledTimes(1);
  });

  it('stays idle when disabled', async () => {
    const { result } = await renderHook(() => useNearbyPlaces({ lat: 41.1, lng: -8.6 }, false), {
      wrapper,
    });
    expect(result.current.fetchStatus).toBe('idle');
    expect(api.guidance).not.toHaveBeenCalled();
  });
});

describe('roundPlacePoint / placesKeys', () => {
  it('rounds both coordinates to 3 decimals', () => {
    expect(roundPlacePoint({ lat: 38.736_96, lng: -9.142_49 })).toEqual({
      lat: 38.737,
      lng: -9.142,
    });
    expect(placesKeys.nearby({ lat: 38.7, lng: -9 })).toEqual([
      'places',
      'nearby',
      '38.700',
      '-9.000',
    ]);
  });
});
