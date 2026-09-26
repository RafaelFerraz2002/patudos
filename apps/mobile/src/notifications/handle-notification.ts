import { type NotificationType } from '@patudos/shared';
import { type Href } from 'expo-router';

function id(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === 'string' && value.length > 0 ? encodeURIComponent(value) : null;
}

/**
 * Where a tapped push goes. `data` is the notification payload plus `type` and
 * `notificationId` (see NOTIFICATION_TYPES). Unknown or malformed payloads → null.
 */
export function routeForNotification(
  data: Record<string, unknown> | null | undefined,
): Href | null {
  if (!data) return null;
  const type = data.type as NotificationType | undefined;
  // Casts: the lost & found screens (Tasks 10–12) are not in the typed-routes manifest yet.
  switch (type) {
    case 'ALERT_NEARBY':
    case 'SIGHTING':
    case 'HAVE_IT': {
      const alertId = id(data, 'alertId');
      return alertId ? (`/alerts/${alertId}` as Href) : null;
    }
    case 'FOUND_NEARBY': {
      const foundReportId = id(data, 'foundReportId');
      return foundReportId ? (`/found/${foundReportId}` as Href) : null;
    }
    case 'MATCH': {
      const alertId = id(data, 'alertId');
      return alertId ? (`/alerts/${alertId}/matches` as Href) : null;
    }
    case 'MESSAGE': {
      const conversationId = id(data, 'conversationId');
      return conversationId ? (`/chat/${conversationId}` as Href) : null;
    }
    default:
      return null;
  }
}
