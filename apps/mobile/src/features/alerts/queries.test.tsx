import { type Alert, type PrivateUser } from '@patudos/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { alertsApi } from '@/api/alerts';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { animalKeys } from '@/features/animals/queries';
import { useOutbox } from '@/offline/outbox-store';
import { alertKeys } from './keys';
import { useAddSighting, useCancelAlert, useCreateAlert, useMarkFound } from './queries';

jest.mock('@/api/alerts', () => ({
  alertsApi: {
    create: jest.fn(),
    addSighting: jest.fn(),
    markFound: jest.fn(),
    cancel: jest.fn(),
  },
}));
jest.mock('@/offline/outbox-photos', () => ({
  stashPhotos: jest.fn(async (id: string, uris: string[]) =>
    uris.map((_, i) => `file:///doc/outbox/${id}/${i}.jpg`),
  ),
  dropPhotos: jest.fn(),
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

const api = alertsApi as jest.Mocked<typeof alertsApi>;
const offline = new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'offline' });

const ANIMAL_ID = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';
const ALERT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const owner = {
  id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  displayName: 'Rita',
  avatar: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  org: null,
};
const alert: Alert = {
  id: ALERT_ID,
  publicSlug: 'bolinhas-abc',
  status: 'ACTIVE',
  lastSeenAt: '2026-09-26T10:00:00.000Z',
  lastSeenLocation: { lat: 41.15, lng: -8.61 },
  description: null,
  rewardCents: null,
  animal: {
    id: ANIMAL_ID,
    name: 'Bolinhas',
    species: 'DOG',
    breed: null,
    sex: 'FEMALE',
    size: 'MEDIUM',
    colors: ['BLACK'],
    distinctiveMarks: null,
    publicSlug: 'bolinhas',
  },
  photos: [],
  owner,
  sightingsCount: 0,
  matchesCount: 0,
  notifiedCount: null,
  isMine: true,
  shareUrl: 'https://patudos.test/a/bolinhas-abc',
  resolvedAt: null,
  createdAt: '2026-09-26T10:05:00.000Z',
};
const body = {
  animalId: ANIMAL_ID,
  lastSeenAt: alert.lastSeenAt,
  lastSeenLocation: alert.lastSeenLocation!,
  description: null,
  rewardCents: null,
};

let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  useOutbox.getState().clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  useSession.setState({
    status: 'signedIn',
    tokens: { accessToken: 'tok', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) },
    user: { id: owner.id } as PrivateUser,
  });
});

describe('useCreateAlert', () => {
  it('seeds the detail cache and invalidates my alerts and the animal', async () => {
    api.create.mockResolvedValue(alert);
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useCreateAlert(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(body);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.create).toHaveBeenCalledWith(body, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(client.getQueryData(alertKeys.detail(ALERT_ID))).toEqual(alert);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: alertKeys.mine() });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: animalKeys.detail(ANIMAL_ID) });
    expect(useOutbox.getState().items).toEqual([]);
  });

  it('queues the alert under its idempotency key when offline and does not seed', async () => {
    api.create.mockRejectedValue(offline);
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useCreateAlert(), { wrapper });

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync(body);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(outcome).toEqual({ queued: true });
    const key = api.create.mock.calls[0]?.[1];
    expect(useOutbox.getState().items).toEqual([
      expect.objectContaining({ id: key, kind: 'alert', userId: owner.id, body, photoUris: [] }),
    ]);
    expect(client.getQueryData(alertKeys.detail(ALERT_ID))).toBeUndefined();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('rethrows API rejections without queueing', async () => {
    api.create.mockRejectedValue(
      new ApiClientError({ statusCode: 422, code: 'ALERT_ALREADY_ACTIVE', message: '' }),
    );
    const { result } = await renderHook(() => useCreateAlert(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync(body)).rejects.toMatchObject({
        code: 'ALERT_ALREADY_ACTIVE',
      });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(useOutbox.getState().items).toEqual([]);
  });
});

describe('useAddSighting', () => {
  const PHOTO_ID = '7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60';
  const sightingBody = {
    seenAt: '2026-09-26T11:00:00.000Z',
    location: { lat: 41.16, lng: -8.62 },
    note: 'Junto ao rio',
    photoId: PHOTO_ID,
  };

  it('invalidates both sighting orders and the alert', async () => {
    api.addSighting.mockResolvedValue({ id: 'sighting-1' } as never);
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useAddSighting(ALERT_ID), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ body: sightingBody, localPhotoUri: 'file:///pick.jpg' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.addSighting).toHaveBeenCalledWith(ALERT_ID, sightingBody, expect.any(String));
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: alertKeys.sightings(ALERT_ID, 'createdAt'),
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: alertKeys.sightings(ALERT_ID, 'seenAt') });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: alertKeys.detail(ALERT_ID),
      exact: true,
    });
  });

  it('queues without the photoId and with the local photo when offline', async () => {
    api.addSighting.mockRejectedValue(offline);
    const { result } = await renderHook(() => useAddSighting(ALERT_ID), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ body: sightingBody, localPhotoUri: 'file:///pick.jpg' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const key = api.addSighting.mock.calls[0]?.[2] as string;
    const [item] = useOutbox.getState().items;
    expect(item).toMatchObject({
      id: key,
      kind: 'sighting',
      body: {
        alertId: ALERT_ID,
        seenAt: sightingBody.seenAt,
        location: sightingBody.location,
        note: 'Junto ao rio',
      },
      photoUris: [`file:///doc/outbox/${key}/0.jpg`],
    });
    expect(item?.body).not.toHaveProperty('photoId');
  });
});

describe('status changes', () => {
  it('useMarkFound refreshes the alert, the feed and the animal', async () => {
    const found = { ...alert, status: 'FOUND' as const };
    api.markFound.mockResolvedValue({ alert: found, reunionPostId: null });
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useMarkFound(ALERT_ID), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ createPost: true });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.markFound).toHaveBeenCalledWith(ALERT_ID, { createPost: true });
    expect(client.getQueryData(alertKeys.detail(ALERT_ID))).toEqual(found);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feed'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: animalKeys.detail(ANIMAL_ID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: alertKeys.mine() });
  });

  it('useCancelAlert refreshes my alerts but not the feed', async () => {
    api.cancel.mockResolvedValue({ ...alert, status: 'CANCELLED' });
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = await renderHook(() => useCancelAlert(ALERT_ID), { wrapper });

    await act(async () => {
      await result.current.mutateAsync();
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: alertKeys.mine() });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['feed'] });
  });
});
