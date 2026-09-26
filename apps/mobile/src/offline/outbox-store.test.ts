import AsyncStorage from '@react-native-async-storage/async-storage';
import { type NewOutboxItem, outboxItemsFor, useOutbox } from './outbox-store';

const alertBody = {
  animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
  lastSeenAt: '2026-09-26T10:00:00.000Z',
  lastSeenLocation: { lat: 41.15, lng: -8.61 },
};
const item = (id: string, userId = 'u1'): NewOutboxItem => ({
  id,
  kind: 'alert',
  userId,
  body: alertBody,
  photoUris: [],
});

beforeEach(async () => {
  useOutbox.getState().clear();
  await AsyncStorage.clear();
});

describe('useOutbox', () => {
  it('enqueues pending items with bookkeeping fields and ignores duplicate ids', () => {
    useOutbox.getState().enqueue(item('k1'));
    useOutbox.getState().enqueue(item('k1'));
    const items = useOutbox.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'k1',
      kind: 'alert',
      userId: 'u1',
      body: alertBody,
      photoUris: [],
      status: 'pending',
      attempts: 0,
      lastError: null,
    });
    expect(new Date(items[0]!.createdAt).toString()).not.toBe('Invalid Date');
  });

  it('persists only the items under patudos.outbox', async () => {
    useOutbox.getState().enqueue(item('k1'));
    await new Promise((r) => setImmediate(r));
    const raw = await AsyncStorage.getItem('patudos.outbox');
    const stored = JSON.parse(raw!) as { state: Record<string, unknown> };
    expect(Object.keys(stored.state)).toEqual(['items']);
    expect(stored.state.items).toEqual(useOutbox.getState().items);
  });

  it('tracks attempts, failures and removal', () => {
    const s = useOutbox.getState();
    s.enqueue(item('k1'));
    s.enqueue(item('k2'));
    s.markSending('k1');
    expect(useOutbox.getState().items[0]).toMatchObject({ status: 'sending', attempts: 1 });
    s.markFailed('k1', 'VALIDATION_ERROR');
    expect(useOutbox.getState().items[0]).toMatchObject({
      status: 'failed',
      lastError: 'VALIDATION_ERROR',
    });
    s.markPending('k1');
    expect(useOutbox.getState().items[0]?.status).toBe('pending');
    s.remove('k1');
    expect(useOutbox.getState().items.map((i) => i.id)).toEqual(['k2']);
  });

  it('puts items interrupted mid-send back to pending on rehydration', async () => {
    const interrupted = {
      ...item('k1'),
      createdAt: '2026-09-26T10:00:00.000Z',
      status: 'sending',
      attempts: 1,
      lastError: null,
    };
    await AsyncStorage.setItem(
      'patudos.outbox',
      JSON.stringify({ state: { items: [interrupted] }, version: 0 }),
    );
    await useOutbox.persist.rehydrate();
    expect(useOutbox.getState().items).toEqual([{ ...interrupted, status: 'pending' }]);
  });
});

describe('outboxItemsFor', () => {
  it("returns only the user's items, oldest first", () => {
    const base = { ...item('x'), status: 'pending' as const, attempts: 0, lastError: null };
    const items = [
      { ...base, id: 'b', userId: 'u1', createdAt: '2026-09-26T10:00:02.000Z' },
      { ...base, id: 'other', userId: 'u2', createdAt: '2026-09-26T10:00:00.000Z' },
      { ...base, id: 'a', userId: 'u1', createdAt: '2026-09-26T10:00:01.000Z' },
    ];
    expect(outboxItemsFor(items, 'u1').map((i) => i.id)).toEqual(['a', 'b']);
    expect(outboxItemsFor(items, null)).toEqual([]);
  });
});
