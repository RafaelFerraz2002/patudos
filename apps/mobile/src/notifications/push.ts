import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { notificationsApi } from '@/api/notifications';
import { i18n } from '@/i18n';
import { setRegisteredPushToken } from './push-token';

/** Expo sends pushes without a channelId, so Android uses this one. */
const ANDROID_CHANNEL_ID = 'default';

let warned = false;

function warnOnce(message: string, err?: unknown) {
  if (warned) return;
  warned = true;
  console.warn(`[push] ${message}`, err ?? '');
}

/** Push only exists on a phone (or an emulator in development). */
export function pushSupported(): boolean {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
  return Device.isDevice || __DEV__;
}

/** Android 13+ only shows the permission prompt once a channel exists. */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: i18n.t('notifications.title'),
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/**
 * Registers this device's Expo push token with the API when permission is already granted.
 * Never asks for permission (the alert-zone screen does, after explaining why) and never
 * throws: push is best-effort (no FCM config on an emulator, no EAS project id, offline…).
 */
export async function registerForPush(): Promise<string | null> {
  try {
    if (!pushSupported()) return null;
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return null;
    const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
    const projectId = extra?.eas?.projectId;
    if (!projectId) {
      warnOnce('EXPO_PROJECT_ID is not set; push notifications are disabled');
      return null;
    }
    await ensureAndroidChannel();
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await notificationsApi.registerDevice({
      expoPushToken: token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    setRegisteredPushToken(token);
    return token;
  } catch (err) {
    warnOnce('could not register for push notifications', err);
    return null;
  }
}

/**
 * Shows the system permission prompt (call it only after explaining why) and registers the
 * device when granted. Resolves with whether notifications are allowed; never throws.
 */
export async function requestPushPermission(): Promise<boolean> {
  try {
    if (!pushSupported()) return false;
    await ensureAndroidChannel();
    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (permission.granted) await registerForPush();
    return permission.granted;
  } catch (err) {
    warnOnce('could not request the notification permission', err);
    return false;
  }
}
