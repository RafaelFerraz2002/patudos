import { useOutbox } from './outbox-store';

/** How many of this user's creations are still waiting to be sent (failed ones excluded). */
export function usePendingOutboxCount(userId: string | null | undefined): number {
  return useOutbox((s) =>
    userId ? s.items.filter((i) => i.userId === userId && i.status !== 'failed').length : 0,
  );
}
