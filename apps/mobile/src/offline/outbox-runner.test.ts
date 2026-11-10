import type { PrivateUser } from '@patudos/shared';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { alertKeys } from '@/features/alerts/keys';
import { foundKeys } from '@/features/found/keys';
import { dropPhotos } from './outbox-photos';
import { flushOutbox, type OutboxDeps } from './outbox-runner';
import { type NewOutboxItem, useOutbox } from './outbox-store';

jest.mock('./outbox-photos', () => ({ dropPhotos: jest.fn(), stashPhotos: jest.fn() }));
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

const user = {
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
} satisfies PrivateUser;
const tokens = { accessToken: 'a', accessExpiresIn: 900, refreshToken: 'r'.repeat(30) };

const alertBody = {
  animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
  lastSeenAt: '2026-09-26T10:00:00.000Z',
  lastSeenLocation: { lat: 41.15, lng: -8.61 },
};
const foundBody = {
  species: 'DOG' as const,
  size: 'SMALL' as const,
  colors: ['BLACK' as const],
  sex: 'UNKNOWN' as const,
  custody: 'WITH_ME' as const,
  location: { lat: 41.1, lng: -8.6 },
  foundAt: '2026-09-26T09:00:00.000Z',
};
const sightingBody = {
  alertId: 'alert-1',
  seenAt: '2026-09-26T11:00:00.000Z',
  location: { lat: 41.12, lng: -8.62 },
  note: 'Perto do parque',
};

const offline = () =>
  new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'Network request failed' });
const rejected = (statusCode: number, code: string) =>
  new ApiClientError({ statusCode, code, message: code });

let deps: {
  queryClient: { invalidateQueries: jest.Mock };
  uploadPhoto: jest.Mock;
  alertsApi: { create: jest.Mock; addSighting: jest.Mock };
  foundApi: { create: jest.Mock };
};

function enqueue(item: NewOutboxItem, createdAt: string) {
  useOutbox.getState().enqueue(item);
  useOutbox.setState((s) => ({
    items: s.items.map((i) => (i.id === item.id ? { ...i, createdAt } : i)),
  }));
}

const flush = () => flushOutbox(deps as unknown as OutboxDeps);
const ids = () => useOutbox.getState().items.map((i) => i.id);

beforeEach(() => {
  jest.clearAllMocks();
  useOutbox.getState().clear();
  useSession.setState({ status: 'signedIn', tokens, user });
  deps = {
    queryClient: { invalidateQueries: jest.fn().mockResolvedValue(undefined) },
    uploadPhoto: jest.fn(async (uri: string) => ({ id: `photo-of-${uri}` })),
    alertsApi: {
      create: jest.fn().mockResolvedValue({}),
      addSighting: jest.fn().mockResolvedValue({}),
    },
    foundApi: { create: jest.fn().mockResolvedValue({}) },
  };
});

describe('flushOutbox', () => {
  it("sends the user's items oldest first with the item id as Idempotency-Key", async () => {
    enqueue(
      { id: 'k-found', kind: 'found', userId: user.id, body: foundBody, photoUris: ['f1', 'f2'] },
      '2026-09-26T10:00:02.000Z',
    );
    enqueue(
      { id: 'k-alert', kind: 'alert', userId: user.id, body: alertBody, photoUris: [] },
      '2026-09-26T10:00:01.000Z',
    );
    enqueue(
      { id: 'k-sight', kind: 'sighting', userId: user.id, body: sightingBody, photoUris: ['s1'] },
      '2026-09-26T10:00:03.000Z',
    );

    const result = await flush();

    expect(result).toEqual({ sent: 3, failed: 0, offline: false });
    expect(deps.alertsApi.create).toHaveBeenCalledWith(alertBody, 'k-alert');
    expect(deps.foundApi.create).toHaveBeenCalledWith(
      { ...foundBody, photoIds: ['photo-of-f1', 'photo-of-f2'] },
      'k-found',
    );
    const { alertId: _alertId, ...sighting } = sightingBody;
    expect(deps.alertsApi.addSighting).toHaveBeenCalledWith(
      'alert-1',
      { ...sighting, photoId: 'photo-of-s1' },
      'k-sight',
    );
    const order = [
      deps.alertsApi.create.mock.invocationCallOrder[0],
      deps.foundApi.create.mock.invocationCallOrder[0],
      deps.alertsApi.addSighting.mock.invocationCallOrder[0],
    ];
    expect(order).toEqual([...order].sort((a, b) => a! - b!));
    expect(ids()).toEqual([]);
    expect(dropPhotos).toHaveBeenCalledWith('k-found');
  });

  it('invalidates the lists each success makes stale', async () => {
    enqueue(
      { id: 'k1', kind: 'alert', userId: user.id, body: alertBody, photoUris: [] },
      '2026-09-26T10:00:01.000Z',
    );
    enqueue(
      { id: 'k2', kind: 'found', userId: user.id, body: foundBody, photoUris: [] },
      '2026-09-26T10:00:02.000Z',
    );
    enqueue(
      { id: 'k3', kind: 'sighting', userId: user.id, body: sightingBody, photoUris: [] },
      '2026-09-26T10:00:03.000Z',
    );
    await flush();
    expect(deps.queryClient.invalidateQueries.mock.calls.map((c) => c[0])).toEqual([
      { queryKey: alertKeys.mine() },
      { queryKey: foundKeys.mine() },
      { queryKey: alertKeys.sightings('alert-1') },
      { queryKey: alertKeys.detail('alert-1'), exact: true },
    ]);
    expect(deps.uploadPhoto).not.toHaveBeenCalled();
  });

  it('stops at the first offline error and keeps that item and the rest pending', async () => {
    enqueue(
      { id: 'k1', kind: 'alert', userId: user.id, body: alertBody, photoUris: [] },
      '2026-09-26T10:00:01.000Z',
    );
    enqueue(
      { id: 'k2', kind: 'found', userId: user.id, body: foundBody, photoUris: ['f1'] },
      '2026-09-26T10:00:02.000Z',
    );
    deps.alertsApi.create.mockRejectedValueOnce(offline());

    const result = await flush();

    expect(result).toEqual({ sent: 0, failed: 0, offline: true });
    expect(deps.foundApi.create).not.toHaveBeenCalled();
    expect(deps.uploadPhoto).not.toHaveBeenCalled();
    expect(useOutbox.getState().items.map((i) => [i.id, i.status])).toEqual([
      ['k1', 'pending'],
      ['k2', 'pending'],
    ]);
    expect(useOutbox.getState().items[0]?.attempts).toBe(1);
    expect(deps.queryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it('treats a photo upload that cannot reach the network as offline', async () => {
    enqueue(
      { id: 'k1', kind: 'found', userId: user.id, body: foundBody, photoUris: ['f1'] },
      '2026-09-26T10:00:01.000Z',
    );
    deps.uploadPhoto.mockRejectedValueOnce(offline());
    expect(await flush()).toMatchObject({ offline: true });
    expect(deps.foundApi.create).not.toHaveBeenCalled();
    expect(useOutbox.getState().items[0]?.status).toBe('pending');
  });

  it('resumes photo uploads after the ones an earlier attempt already uploaded', async () => {
    enqueue(
      { id: 'k1', kind: 'found', userId: user.id, body: foundBody, photoUris: ['f1', 'f2', 'f3'] },
      '2026-09-26T10:00:01.000Z',
    );
    deps.uploadPhoto
      .mockResolvedValueOnce({ id: 'p1' })
      .mockRejectedValueOnce(offline())
      .mockImplementation(async (uri: string) => ({ id: `retry-${uri}` }));

    expect(await flush()).toMatchObject({ offline: true });
    expect(useOutbox.getState().items[0]?.uploadedPhotoIds).toEqual(['p1']);

    expect(await flush()).toMatchObject({ sent: 1 });
    expect(deps.uploadPhoto.mock.calls.map((c) => c[0])).toEqual(['f1', 'f2', 'f2', 'f3']);
    expect(deps.foundApi.create).toHaveBeenCalledWith(
      { ...foundBody, photoIds: ['p1', 'retry-f2', 'retry-f3'] },
      'k1',
    );
  });

  describe('photos the API cleaned up after an earlier upload', () => {
    const gone = () => rejected(404, 'PHOTO_NOT_FOUND');

    it('re-uploads once when the photos it uploaded earlier are gone', async () => {
      enqueue(
        { id: 'k1', kind: 'found', userId: user.id, body: foundBody, photoUris: ['f1', 'f2'] },
        '2026-09-26T10:00:01.000Z',
      );
      useOutbox.getState().setUploadedPhotoIds('k1', ['old-1', 'old-2']);
      deps.foundApi.create.mockRejectedValueOnce(gone()).mockResolvedValueOnce({});

      expect(await flush()).toEqual({ sent: 1, failed: 0, offline: false });
      expect(deps.uploadPhoto.mock.calls.map((c) => c[0])).toEqual(['f1', 'f2']);
      expect(deps.foundApi.create).toHaveBeenCalledTimes(2);
      expect(deps.foundApi.create).toHaveBeenNthCalledWith(
        1,
        { ...foundBody, photoIds: ['old-1', 'old-2'] },
        'k1',
      );
      expect(deps.foundApi.create).toHaveBeenNthCalledWith(
        2,
        { ...foundBody, photoIds: ['photo-of-f1', 'photo-of-f2'] },
        'k1',
      );
      expect(ids()).toEqual([]);
    });

    it('re-uploads once for a sighting too', async () => {
      enqueue(
        { id: 'k2', kind: 'sighting', userId: user.id, body: sightingBody, photoUris: ['s1'] },
        '2026-09-26T10:00:01.000Z',
      );
      useOutbox.getState().setUploadedPhotoIds('k2', ['old-s']);
      deps.alertsApi.addSighting.mockRejectedValueOnce(gone()).mockResolvedValueOnce({});

      expect(await flush()).toMatchObject({ sent: 1, failed: 0 });
      expect(deps.uploadPhoto).toHaveBeenCalledTimes(1);
      const { alertId: _alertId, ...sighting } = sightingBody;
      expect(deps.alertsApi.addSighting).toHaveBeenNthCalledWith(
        2,
        'alert-1',
        { ...sighting, photoId: 'photo-of-s1' },
        'k2',
      );
      expect(ids()).toEqual([]);
    });

    it('a second PHOTO_NOT_FOUND marks the item failed', async () => {
      enqueue(
        { id: 'k3', kind: 'found', userId: user.id, body: foundBody, photoUris: ['f1'] },
        '2026-09-26T10:00:01.000Z',
      );
      useOutbox.getState().setUploadedPhotoIds('k3', ['old-1']);
      deps.foundApi.create.mockRejectedValue(gone());

      expect(await flush()).toMatchObject({ sent: 0, failed: 1 });
      expect(deps.foundApi.create).toHaveBeenCalledTimes(2);
      expect(useOutbox.getState().items[0]?.status).toBe('failed');
    });

    it('without earlier uploads it does not retry', async () => {
      enqueue(
        { id: 'k4', kind: 'found', userId: user.id, body: foundBody, photoUris: ['f1'] },
        '2026-09-26T10:00:01.000Z',
      );
      deps.foundApi.create.mockRejectedValue(gone());

      expect(await flush()).toMatchObject({ sent: 0, failed: 1 });
      expect(deps.foundApi.create).toHaveBeenCalledTimes(1);
      expect(useOutbox.getState().items[0]?.status).toBe('failed');
    });
  });

  it('marks a 4xx rejection as failed and carries on with the next item', async () => {
    enqueue(
      { id: 'k1', kind: 'alert', userId: user.id, body: alertBody, photoUris: [] },
      '2026-09-26T10:00:01.000Z',
    );
    enqueue(
      { id: 'k2', kind: 'found', userId: user.id, body: foundBody, photoUris: [] },
      '2026-09-26T10:00:02.000Z',
    );
    deps.alertsApi.create.mockRejectedValueOnce(rejected(422, 'VALIDATION_ERROR'));

    const result = await flush();

    expect(result).toEqual({ sent: 1, failed: 1, offline: false });
    expect(useOutbox.getState().items).toEqual([
      expect.objectContaining({ id: 'k1', status: 'failed', lastError: 'VALIDATION_ERROR' }),
    ]);
    expect(dropPhotos).not.toHaveBeenCalledWith('k1');

    // Failed items wait for the user; they are not retried.
    deps.alertsApi.create.mockClear();
    await flush();
    expect(deps.alertsApi.create).not.toHaveBeenCalled();
  });

  it('keeps server errors pending for a later retry', async () => {
    enqueue(
      { id: 'k1', kind: 'alert', userId: user.id, body: alertBody, photoUris: [] },
      '2026-09-26T10:00:01.000Z',
    );
    deps.alertsApi.create.mockRejectedValueOnce(rejected(503, 'HTTP_503'));
    expect(await flush()).toEqual({ sent: 0, failed: 0, offline: false });
    expect(useOutbox.getState().items[0]?.status).toBe('pending');
  });

  it("only sends the signed-in user's items", async () => {
    enqueue(
      { id: 'mine', kind: 'alert', userId: user.id, body: alertBody, photoUris: [] },
      '2026-09-26T10:00:01.000Z',
    );
    enqueue(
      { id: 'theirs', kind: 'alert', userId: 'someone-else', body: alertBody, photoUris: [] },
      '2026-09-26T10:00:00.000Z',
    );
    await flush();
    expect(deps.alertsApi.create).toHaveBeenCalledTimes(1);
    expect(deps.alertsApi.create).toHaveBeenCalledWith(alertBody, 'mine');
    expect(ids()).toEqual(['theirs']);
  });

  it('does nothing until the profile is known; an overlapping call waits for the running one', async () => {
    enqueue(
      { id: 'k1', kind: 'alert', userId: user.id, body: alertBody, photoUris: [] },
      '2026-09-26T10:00:01.000Z',
    );
    useSession.setState({ status: 'signedIn', tokens, user: null });
    expect(await flush()).toEqual({ sent: 0, failed: 0, offline: false });
    expect(deps.alertsApi.create).not.toHaveBeenCalled();

    useSession.setState({ user });
    let release!: () => void;
    deps.alertsApi.create.mockReturnValueOnce(new Promise<void>((r) => (release = r)));
    const first = flush();
    const second = flush();
    release();
    expect(await second).toEqual({ sent: 1, failed: 0, offline: false });
    expect(await first).toEqual({ sent: 1, failed: 0, offline: false });
    expect(deps.alertsApi.create).toHaveBeenCalledTimes(1);
  });
});
