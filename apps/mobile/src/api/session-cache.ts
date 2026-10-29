import { type QueryClient } from '@tanstack/react-query';
import { useSession } from '@/auth/session-store';

/**
 * The only place that drops cached server state when a session ends: every transition to
 * `signedOut` (the profile's "Terminar sessão", deleting the account and the forced sign-out
 * when the refresh is rejected) removes all queries and mutations. Query keys are not
 * per user (`['animals','mine']`, `['me']`, conversations…), so without this the next
 * account on the same phone would first see the previous one's data. Returns the unsubscribe.
 */
export function clearCacheOnSignOut(queryClient: QueryClient): () => void {
  return useSession.subscribe((state, prev) => {
    if (state.status === 'signedOut' && prev.status !== 'signedOut') queryClient.clear();
  });
}
