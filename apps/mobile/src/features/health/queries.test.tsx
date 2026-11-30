import { type HealthEntry, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { animalsApi } from '@/api/animals';
import { meApi } from '@/api/auth';
import { healthApi } from '@/api/health';
import { useSession } from '@/auth/session-store';
import { meQueryKey } from '@/auth/use-me';
import { useDeleteAnimal } from '@/features/animals/queries';
import { healthKeys } from './keys';
import {
  useCreateHealthEntry,
  useDeleteHealthEntry,
  useHealthEntries,
  useHealthEntry,
  useLatestWeights,
  useSetHealthReminders,
  useUpcomingHealth,
  useUpdateHealthEntry,
} from './queries';

jest.mock('@/api/health', () => ({
  healthApi: {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    upcoming: jest.fn(),
  },
}));
jest.mock('@/api/animals', () => ({ animalsApi: { remove: jest.fn() } }));
jest.mock('@/api/auth', () => ({
  ...jest.requireActual('@/api/auth'),
  meApi: { get: jest.fn(), update: jest.fn() },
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

const api = healthApi as jest.Mocked<typeof healthApi>;
const ANIMAL = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';
const ME = { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', healthReminders: true } as PrivateUser;

const entry = (id: string, over: Partial<HealthEntry> = {}): HealthEntry => ({
  id,
  animalId: ANIMAL,
  type: 'VACCINE',
  date: '2026-10-01',
  title: 'Raiva',
  weightKg: null,
  notes: null,
  nextDueAt: null,
  pending: false,
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  ...over,
});

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: ME,
  });
});

describe('useHealthEntries', () => {
  it('pages the history with the cursor, keyed by the type filter', async () => {
    api.list
      .mockResolvedValueOnce({ items: [entry('e1')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [entry('e2')], nextCursor: null });
    const types = ['DEWORMING_INTERNAL', 'DEWORMING_EXTERNAL'] as const;
    const { result } = await renderHook(() => useHealthEntries(ANIMAL, types), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(api.list.mock.calls).toEqual([
      [ANIMAL, { types, cursor: undefined }],
      [ANIMAL, { types, cursor: 'c1' }],
    ]);
    expect(client.getQueryData(healthKeys.list(ANIMAL, types))).toBeTruthy();
  });
});

describe('useHealthEntry', () => {
  it('starts from an entry already in a cached page (no spinner), then refreshes it', async () => {
    client.setQueryData(healthKeys.list(ANIMAL, []), {
      pages: [{ items: [entry('e1', { title: 'Raiva' })], nextCursor: null }],
      pageParams: [undefined],
    });
    // The refresh stays pending until the cached value has been checked: with an already resolved
    // mock, the async renderHook could flush it first and the first expectation lost the race (#92).
    let refresh!: (fresh: HealthEntry) => void;
    api.get.mockReturnValue(new Promise<HealthEntry>((resolve) => (refresh = resolve)));
    const { result } = await renderHook(() => useHealthEntry(ANIMAL, 'e1'), { wrapper });
    expect(result.current.data?.title).toBe('Raiva');
    await act(async () => refresh(entry('e1', { title: 'Raiva (fresh)' })));
    await waitFor(() => expect(result.current.data?.title).toBe('Raiva (fresh)'));
  });

  it('also finds it in the upcoming list ("Registar como feito" from "Próximos cuidados")', async () => {
    const item = { ...entry('e9', { title: 'Pipeta' }), animal: { id: ANIMAL, name: 'Mia' } };
    client.setQueryData(healthKeys.upcoming(), {
      pages: [{ items: [item], nextCursor: null }],
      pageParams: [undefined],
    });
    api.get.mockReturnValue(new Promise(() => {}));
    const { result } = await renderHook(() => useHealthEntry(ANIMAL, 'e9'), { wrapper });
    expect(result.current.data?.title).toBe('Pipeta');
  });

  it('asks the API when it is not cached', async () => {
    api.get.mockResolvedValue(entry('e3'));
    const { result } = await renderHook(() => useHealthEntry(ANIMAL, 'e3'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith(ANIMAL, 'e3');
  });
});

describe('useUpcomingHealth and useLatestWeights', () => {
  it('all animals or one; the two latest weights', async () => {
    api.upcoming.mockResolvedValue({ items: [], nextCursor: null });
    api.list.mockResolvedValue({ items: [], nextCursor: null });
    const all = await renderHook(() => useUpcomingHealth(), { wrapper });
    const one = await renderHook(() => useUpcomingHealth(ANIMAL), { wrapper });
    const weights = await renderHook(() => useLatestWeights(ANIMAL), { wrapper });
    await waitFor(() => expect(all.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(one.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(weights.result.current.isSuccess).toBe(true));
    expect(api.upcoming.mock.calls).toEqual([
      [{ animalId: undefined, cursor: undefined }],
      [{ animalId: ANIMAL, cursor: undefined }],
    ]);
    expect(api.list).toHaveBeenCalledWith(ANIMAL, { types: ['WEIGHT'], limit: 2 });
  });
});

describe('mutations invalidate the whole booklet (pending flags of a series change)', () => {
  const seedCaches = () => {
    for (const key of [
      healthKeys.list(ANIMAL, []),
      healthKeys.upcoming(),
      healthKeys.upcoming(ANIMAL),
      healthKeys.weights(ANIMAL),
    ]) {
      client.setQueryData(key, { pages: [], pageParams: [] });
    }
  };
  const allInvalidated = () =>
    client
      .getQueryCache()
      .findAll({ queryKey: healthKeys.all })
      .every((q) => q.state.isInvalidated);

  it('create', async () => {
    seedCaches();
    api.create.mockResolvedValue(entry('e1'));
    const { result } = await renderHook(() => useCreateHealthEntry(ANIMAL), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ type: 'VACCINE', date: '2026-10-30', title: 'Raiva' });
    });
    expect(api.create).toHaveBeenCalledWith(ANIMAL, {
      type: 'VACCINE',
      date: '2026-10-30',
      title: 'Raiva',
    });
    expect(allInvalidated()).toBe(true);
  });

  it('update (the cached entry is replaced at once)', async () => {
    seedCaches();
    api.update.mockResolvedValue(entry('e1', { nextDueAt: null }));
    const { result } = await renderHook(() => useUpdateHealthEntry(ANIMAL, 'e1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ nextDueAt: null });
    });
    expect(api.update).toHaveBeenCalledWith(ANIMAL, 'e1', { nextDueAt: null });
    expect(client.getQueryData(healthKeys.entry(ANIMAL, 'e1'))).toEqual(
      entry('e1', { nextDueAt: null }),
    );
    expect(allInvalidated()).toBe(true);
  });

  it('delete (the entry query is dropped)', async () => {
    seedCaches();
    client.setQueryData(healthKeys.entry(ANIMAL, 'e1'), entry('e1'));
    api.remove.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeleteHealthEntry(ANIMAL, 'e1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(api.remove).toHaveBeenCalledWith(ANIMAL, 'e1');
    expect(client.getQueryData(healthKeys.entry(ANIMAL, 'e1'))).toBeUndefined();
    expect(allInvalidated()).toBe(true);
  });

  it('deleting the animal', async () => {
    seedCaches();
    (animalsApi.remove as jest.Mock).mockResolvedValue(undefined);
    const { result } = await renderHook(() => useDeleteAnimal(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(ANIMAL);
    });
    expect(allInvalidated()).toBe(true);
  });
});

describe('useSetHealthReminders', () => {
  it('switches at once and keeps the server answer', async () => {
    client.setQueryData(meQueryKey, ME);
    let resolve!: (u: PrivateUser) => void;
    (meApi.update as jest.Mock).mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = await renderHook(() => useSetHealthReminders(), { wrapper });
    await act(async () => {
      result.current.mutate(false);
    });
    expect(meApi.update).toHaveBeenCalledWith({ healthReminders: false });
    expect(client.getQueryData<PrivateUser>(meQueryKey)?.healthReminders).toBe(false);
    await act(async () => resolve({ ...ME, healthReminders: false }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(useSession.getState().user?.healthReminders).toBe(false);
  });

  it('puts the old value back when the request fails', async () => {
    client.setQueryData(meQueryKey, ME);
    (meApi.update as jest.Mock).mockRejectedValue(new Error('offline'));
    const { result } = await renderHook(() => useSetHealthReminders(), { wrapper });
    await act(async () => {
      result.current.mutate(false);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(client.getQueryData<PrivateUser>(meQueryKey)?.healthReminders).toBe(true);
  });
});
