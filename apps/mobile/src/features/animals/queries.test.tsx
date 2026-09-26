import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { authedFetch } from '@/api/authed-fetch';
import { useSession } from '@/auth/session-store';
import { animalKeys, useCreateAnimal, useDeleteAnimal, useMyAnimals } from './queries';

jest.mock('@/api/authed-fetch', () => ({ authedFetch: jest.fn() }));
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
const authedFetchMock = authedFetch as jest.MockedFunction<typeof authedFetch>;

const variant = { url: 'https://cdn.test/p.webp', width: 320, height: 240 };
const animal = {
  id: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
  name: 'Bolinhas',
  species: 'DOG',
  breed: null,
  sex: 'FEMALE',
  birthDate: null,
  birthPrecision: null,
  size: 'MEDIUM',
  colors: ['BLACK'],
  distinctiveMarks: null,
  neutered: null,
  publicSlug: 'bolinhas',
  photos: [
    { id: '7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60', thumb: variant, medium: variant, large: variant },
  ],
  owner: {
    id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    displayName: 'Rita',
    avatar: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  followersCount: 0,
  postsCount: 0,
  createdAt: '2026-01-02T00:00:00.000Z',
  microchip: null,
  qrToken: 'qr',
};

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  authedFetchMock.mockReset();
  // Infinite gcTime so unobserved cache entries written by mutations survive the assertions.
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: null,
  });
});

describe('useMyAnimals', () => {
  it('lists the signed-in user’s animals', async () => {
    authedFetchMock.mockResolvedValue([animal]);
    const { result } = await renderHook(() => useMyAnimals(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.name).toBe('Bolinhas');
    expect(authedFetchMock).toHaveBeenCalledWith('/v1/me/animals', expect.anything());
  });

  it('does not run while signed out', async () => {
    useSession.setState({ status: 'signedOut', tokens: null });
    const { result } = await renderHook(() => useMyAnimals(), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(authedFetchMock).not.toHaveBeenCalled();
  });
});

describe('mutations', () => {
  it('create seeds the detail cache and invalidates the list', async () => {
    authedFetchMock.mockResolvedValue(animal);
    client.setQueryData(animalKeys.mine(), []);
    const { result } = await renderHook(() => useCreateAnimal(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        name: 'Bolinhas',
        species: 'DOG',
        sex: 'FEMALE',
        size: 'MEDIUM',
        colors: ['BLACK'],
      });
    });
    expect(authedFetchMock).toHaveBeenCalledWith(
      '/v1/animals',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(client.getQueryData(animalKeys.detail(animal.id))).toEqual(animal);
    expect(client.getQueryState(animalKeys.mine())?.isInvalidated).toBe(true);
  });

  it('delete drops the detail cache', async () => {
    authedFetchMock.mockResolvedValue(undefined);
    client.setQueryData(animalKeys.detail(animal.id), animal);
    const { result } = await renderHook(() => useDeleteAnimal(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(animal.id);
    });
    expect(authedFetchMock).toHaveBeenCalledWith(`/v1/animals/${animal.id}`, { method: 'DELETE' });
    expect(client.getQueryData(animalKeys.detail(animal.id))).toBeUndefined();
  });
});
