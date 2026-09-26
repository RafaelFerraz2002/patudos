import { clearOutbox, discardOutboxItem } from './outbox-actions';
import { dropPhotos } from './outbox-photos';
import { type NewOutboxItem, useOutbox } from './outbox-store';

jest.mock('./outbox-photos', () => ({ dropPhotos: jest.fn(), stashPhotos: jest.fn() }));

const item = (id: string, userId = 'u1'): NewOutboxItem => ({
  id,
  kind: 'found',
  userId,
  body: {
    species: 'DOG',
    size: 'SMALL',
    colors: ['BLACK'],
    sex: 'UNKNOWN',
    custody: 'WITH_ME',
    location: { lat: 41.1, lng: -8.6 },
    foundAt: '2026-09-26T09:00:00.000Z',
  },
  photoUris: [`file:///doc/outbox/${id}/0-a.jpg`],
});

beforeEach(() => {
  jest.clearAllMocks();
  useOutbox.getState().clear();
});

it('clearOutbox drops the photos of every queued item (any user) before emptying the queue', () => {
  const s = useOutbox.getState();
  s.enqueue(item('k1'));
  s.enqueue(item('k2', 'u2'));
  s.markFailed('k2', 'VALIDATION_ERROR');
  (dropPhotos as jest.Mock).mockImplementation(() => {
    // Photos go first: the items are still in the queue when each drop happens.
    expect(useOutbox.getState().items).toHaveLength(2);
  });

  clearOutbox();

  expect((dropPhotos as jest.Mock).mock.calls).toEqual([['k1'], ['k2']]);
  expect(useOutbox.getState().items).toEqual([]);
});

it('discardOutboxItem removes a failed item and its photos, leaving the rest', () => {
  const s = useOutbox.getState();
  s.enqueue(item('k1'));
  s.enqueue(item('k2'));
  s.markFailed('k1', 'VALIDATION_ERROR');

  discardOutboxItem('k1');

  expect(dropPhotos).toHaveBeenCalledWith('k1');
  expect(dropPhotos).toHaveBeenCalledTimes(1);
  expect(useOutbox.getState().items.map((i) => i.id)).toEqual(['k2']);
});
