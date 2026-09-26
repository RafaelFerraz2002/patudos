import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useSession } from '@/auth/session-store';
import { meQueryKey, useMe } from '@/auth/use-me';
import { flushOutbox } from './outbox-runner';

/**
 * Flushes the outbox when the app starts signed in (once the user id is known), when the
 * connection comes back and when the app returns to the foreground. Renders nothing.
 */
export function OutboxBootstrap() {
  const queryClient = useQueryClient();
  // The outbox is per user, so the flush waits for the profile (cached; shared with screens).
  useMe();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const userId = useSession((s) => (s.status === 'signedIn' ? s.user?.id : undefined));

  useEffect(() => {
    if (!signedIn) return;
    const flush = () => {
      if (!userId) {
        // Started offline: the profile failed to load, so retry it (the flush follows).
        if (queryClient.getQueryState(meQueryKey)?.status === 'error') {
          void queryClient.refetchQueries({ queryKey: meQueryKey });
        }
        return;
      }
      flushOutbox({ queryClient }).catch((err: unknown) =>
        console.warn('[outbox] flush failed', err),
      );
    };
    if (userId) flush();
    const unsubscribeNet = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) flush();
    });
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') flush();
    });
    return () => {
      unsubscribeNet();
      appState.remove();
    };
  }, [queryClient, signedIn, userId]);

  return null;
}
