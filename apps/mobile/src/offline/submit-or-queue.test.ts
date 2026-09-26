import { ApiClientError } from '@/api/client';
import { stashPhotos } from './outbox-photos';
import { useOutbox } from './outbox-store';
import { isOfflineError, submitOrQueue } from './submit-or-queue';

jest.mock('./outbox-photos', () => ({
  stashPhotos: jest.fn(async (id: string, uris: string[]) =>
    uris.map((_, i) => `file:///doc/outbox/${id}/${i}.jpg`),
  ),
  dropPhotos: jest.fn(),
}));

const body = {
  alertId: 'alert-1',
  seenAt: '2026-09-26T11:00:00.000Z',
  location: { lat: 41.12, lng: -8.62 },
};
const input = (run: (key: string) => Promise<unknown>) => ({
  id: 'key-1',
  kind: 'sighting' as const,
  userId: 'u1',
  body,
  photoUris: ['file:///cache/pick.jpg'],
  run,
});
const offline = new ApiClientError({ statusCode: 0, code: 'NETWORK_ERROR', message: 'offline' });

beforeEach(() => {
  jest.clearAllMocks();
  useOutbox.getState().clear();
});

describe('isOfflineError', () => {
  it('is true only for requests that never reached the API', () => {
    expect(isOfflineError(offline)).toBe(true);
    expect(
      isOfflineError(
        new ApiClientError({ statusCode: 422, code: 'VALIDATION_ERROR', message: '' }),
      ),
    ).toBe(false);
    expect(
      isOfflineError(new ApiClientError({ statusCode: 0, code: 'FILE_TOO_LARGE', message: '' })),
    ).toBe(false);
    expect(isOfflineError(new Error('boom'))).toBe(false);
  });
});

describe('submitOrQueue', () => {
  it('returns the result when the request goes through, using the id as key', async () => {
    const run = jest.fn().mockResolvedValue({ id: 'sighting-1' });
    await expect(submitOrQueue(input(run))).resolves.toEqual({
      queued: false,
      result: { id: 'sighting-1' },
    });
    expect(run).toHaveBeenCalledWith('key-1');
    expect(stashPhotos).not.toHaveBeenCalled();
    expect(useOutbox.getState().items).toEqual([]);
  });

  it('queues the creation with local photo copies when offline', async () => {
    await expect(submitOrQueue(input(() => Promise.reject(offline)))).resolves.toEqual({
      queued: true,
    });
    expect(stashPhotos).toHaveBeenCalledWith('key-1', ['file:///cache/pick.jpg']);
    expect(useOutbox.getState().items).toEqual([
      expect.objectContaining({
        id: 'key-1',
        kind: 'sighting',
        userId: 'u1',
        body,
        photoUris: ['file:///doc/outbox/key-1/0.jpg'],
        status: 'pending',
      }),
    ]);
  });

  it('rethrows any other error without queuing', async () => {
    const rejected = new ApiClientError({ statusCode: 404, code: 'ALERT_NOT_FOUND', message: '' });
    await expect(submitOrQueue(input(() => Promise.reject(rejected)))).rejects.toBe(rejected);
    expect(useOutbox.getState().items).toEqual([]);
    expect(stashPhotos).not.toHaveBeenCalled();
  });
});
