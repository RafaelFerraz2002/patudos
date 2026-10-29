import * as Notifications from 'expo-notifications';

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

/** The current permission, never throwing (an unreadable one counts as blocked). */
export async function readPushState(): Promise<PushState> {
  try {
    return pushStateOf(await Notifications.getPermissionsAsync());
  } catch {
    return 'blocked';
  }
}
