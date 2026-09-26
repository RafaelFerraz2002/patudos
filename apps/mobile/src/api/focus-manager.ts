import { focusManager } from '@tanstack/react-query';
import { AppState, type AppStateStatus } from 'react-native';

/**
 * On React Native TanStack Query cannot see the app going to the background, so it would
 * consider the app always focused: refetch intervals (chat polling, which also marks messages
 * as read) would keep running with the app in the background. Wiring `focusManager` to
 * AppState pauses them (`refetchIntervalInBackground: false`) and refetches on return.
 */
export function installAppStateFocus(): void {
  focusManager.setEventListener((handleFocus) => {
    const subscription = AppState.addEventListener('change', (status: AppStateStatus) =>
      handleFocus(status === 'active'),
    );
    return () => subscription.remove();
  });
}
