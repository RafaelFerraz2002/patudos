import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { useSession } from '@/auth/session-store';
import { routeForNotification } from './handle-notification';
import { registerForPush } from './push';

// Foreground pushes are shown like background ones.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function open(response: Notifications.NotificationResponse) {
  // Cleared so the same tap is not replayed as a "cold start" after the next sign-in.
  Notifications.clearLastNotificationResponseAsync().catch(() => {});
  const href = routeForNotification(response.notification.request.content.data);
  if (href) router.push(href);
}

/**
 * Registers the device for push once signed in and opens the right screen when a push is
 * tapped (also the one that cold-started the app). Renders nothing.
 */
export function PushBootstrap() {
  const signedIn = useSession((s) => s.status === 'signedIn');

  useEffect(() => {
    if (signedIn) void registerForPush();
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (active && response) open(response);
      })
      .catch(() => {});
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => {
      active = false;
      subscription.remove();
    };
  }, [signedIn]);

  return null;
}
