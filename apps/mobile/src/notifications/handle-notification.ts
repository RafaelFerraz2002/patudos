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
  switch (type) {
    case 'ALERT_NEARBY':
    case 'SIGHTING':
    case 'HAVE_IT': {
      const alertId = id(data, 'alertId');
      return alertId ? `/alerts/${alertId}` : null;
    }
    case 'FOUND_NEARBY': {
      const foundReportId = id(data, 'foundReportId');
      return foundReportId ? `/found/${foundReportId}` : null;
    }
    case 'MATCH': {
      // The finder may not open the alert's matches (owner-only); rows without `side`
      // predate it and were only ever useful to the alert owner.
      if (data.side === 'FOUND') {
        const foundReportId = id(data, 'foundReportId');
        return foundReportId ? `/found/${foundReportId}/matches` : null;
      }
      const alertId = id(data, 'alertId');
      return alertId ? `/alerts/${alertId}/matches` : null;
    }
    case 'MESSAGE': {
      const conversationId = id(data, 'conversationId');
      return conversationId ? `/chat/${conversationId}` : null;
    }
    case 'QR_SCAN': {
      const animalId = id(data, 'animalId');
      // Task 4 adds the /animals/[id]/qr screen; the cast goes once the typed route exists.
      return animalId ? (`/animals/${animalId}/qr` as Href) : null;
    }
    default:
      return null;
  }
}
