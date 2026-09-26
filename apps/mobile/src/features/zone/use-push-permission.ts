import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { requestPushPermission } from '@/notifications/push';

/**
 * - `undetermined`: never asked → explain, then ask.
 * - `denied`: refused but the system lets us ask again → explain, then ask.
 * - `blocked`: refused for good → only the settings app can change it.
 */
export type PushState = 'loading' | 'granted' | 'undetermined' | 'denied' | 'blocked';

type Permission = Pick<
  Notifications.NotificationPermissionsStatus,
  'granted' | 'status' | 'canAskAgain'
>;

export function pushStateOf(permission: Permission): PushState {
  if (permission.granted) return 'granted';
  if (permission.status === 'undetermined') return 'undetermined';
  return permission.canAskAgain ? 'denied' : 'blocked';
}

async function readPushState(): Promise<PushState> {
  try {
    return pushStateOf(await Notifications.getPermissionsAsync());
  } catch {
    return 'blocked';
  }
}

/**
 * Notification permission state for the alert-zone screen. Never prompts by itself: `allow()`
 * is called from the button shown next to the explanation. Re-read when the app comes back to
 * the foreground (the user may have changed it in the settings app).
 */
export function usePushPermission() {
  const [state, setState] = useState<PushState>('loading');
  const [asking, setAsking] = useState(false);

  const refresh = useCallback(async () => {
    const next = await readPushState();
    setState(next);
  }, []);

  useEffect(() => {
    let active = true;
    const update = () =>
      void readPushState().then((next) => {
        if (active) setState(next);
      });
    update();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') update();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  /** System prompt; registers this device with the API when granted (see requestPushPermission). */
  const allow = useCallback(async () => {
    setAsking(true);
    try {
      await requestPushPermission();
      await refresh();
    } finally {
      setAsking(false);
    }
  }, [refresh]);

  return { state, asking, allow };
}
