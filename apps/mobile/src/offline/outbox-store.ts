import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type CreateAlertBody,
  type CreateFoundReportBody,
  type CreateSightingBody,
} from '@patudos/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type OutboxKind = 'alert' | 'found' | 'sighting';
export type OutboxStatus = 'pending' | 'sending' | 'failed';
export type OutboxSightingBody = CreateSightingBody & { alertId: string };
export type OutboxBody = CreateAlertBody | CreateFoundReportBody | OutboxSightingBody;

export interface OutboxItem {
  /** Also the `Idempotency-Key`, so a replay after a lost response never duplicates. */
  id: string;
  kind: OutboxKind;
  /** Only the user who queued the item flushes it (shared phones, account switches). */
  userId: string;
  createdAt: string;
  body: OutboxBody;
  /** Local copies under documentDirectory/outbox/<id>/; uploaded at flush time. */
  photoUris: string[];
  /** Ids of `photoUris` already uploaded by an earlier attempt, in order (skipped on retry). */
  uploadedPhotoIds?: string[];
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
}

export type NewOutboxItem = Omit<OutboxItem, 'status' | 'attempts' | 'lastError' | 'createdAt'>;

interface OutboxState {
  items: OutboxItem[];
  enqueue: (item: NewOutboxItem) => void;
  markSending: (id: string) => void;
  /** Back to pending after a network failure mid-send (still offline). */
  markPending: (id: string) => void;
  markFailed: (id: string, error: string) => void;
  setUploadedPhotoIds: (id: string, photoIds: string[]) => void;
  /** Store only; use `discardOutboxItem` / `clearOutbox` (outbox-actions) to also drop photos. */
  remove: (id: string) => void;
  clear: () => void;
}

const patch = (items: OutboxItem[], id: string, fn: (item: OutboxItem) => OutboxItem) =>
  items.map((item) => (item.id === id ? fn(item) : item));

/** Emergency creations made offline; persisted so they survive an app restart. */
export const useOutbox = create<OutboxState>()(
  persist(
    (set) => ({
      items: [],
      enqueue: (item) =>
        set((s) =>
          s.items.some((i) => i.id === item.id)
            ? s
            : {
                items: [
                  ...s.items,
                  {
                    ...item,
                    createdAt: new Date().toISOString(),
                    status: 'pending',
                    attempts: 0,
                    lastError: null,
                  },
                ],
              },
        ),
      markSending: (id) =>
        set((s) => ({
          items: patch(s.items, id, (i) => ({ ...i, status: 'sending', attempts: i.attempts + 1 })),
        })),
      markPending: (id) =>
        set((s) => ({ items: patch(s.items, id, (i) => ({ ...i, status: 'pending' })) })),
      markFailed: (id, error) =>
        set((s) => ({
          items: patch(s.items, id, (i) => ({ ...i, status: 'failed', lastError: error })),
        })),
      setUploadedPhotoIds: (id, photoIds) =>
        set((s) => ({
          items: patch(s.items, id, (i) => ({ ...i, uploadedPhotoIds: photoIds })),
        })),
      remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
      clear: () => set({ items: [] }),
    }),
    {
      name: 'patudos.outbox',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ items: s.items }),
      // An app killed mid-send leaves items in 'sending'; they are retried on the next flush.
      merge: (persisted, current) => {
        const items = ((persisted as { items?: OutboxItem[] } | undefined)?.items ?? []).map(
          (i): OutboxItem => (i.status === 'sending' ? { ...i, status: 'pending' } : i),
        );
        return { ...current, items };
      },
    },
  ),
);

/** The user's items, oldest first. */
export function outboxItemsFor(items: OutboxItem[], userId: string | null | undefined) {
  if (!userId) return [];
  return items
    .filter((i) => i.userId === userId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
