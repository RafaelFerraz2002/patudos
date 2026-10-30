import { type NotificationType } from '@patudos/shared';
import { type Href } from 'expo-router';

function id(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === 'string' && value.length > 0 ? encodeURIComponent(value) : null;
}

/** The alert scrolled to (and outlining) one of its sightings; without one, its top. */
function alertFocusedOn(data: Record<string, unknown>): Href | null {
  const alertId = id(data, 'alertId');
  if (!alertId) return null;
  const sightingId = id(data, 'sightingId');
  return sightingId ? `/alerts/${alertId}?focus=${sightingId}` : `/alerts/${alertId}`;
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
    case 'SIGHTING': {
      const alertId = id(data, 'alertId');
      return alertId ? `/alerts/${alertId}` : null;
    }
    case 'HAVE_IT':
      return alertFocusedOn(data);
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
      // Found while lost: the find is a HAVE_IT sighting on the alert — open it there.
      if (id(data, 'alertId') && id(data, 'sightingId')) return alertFocusedOn(data);
      const animalId = id(data, 'animalId');
      return animalId ? `/animals/${animalId}/qr` : null;
    }
    case 'HEALTH_REMINDER': {
      // The animal's "Saúde" tab: what is due is at its top.
      const animalId = id(data, 'animalId');
      return animalId ? `/animals/${animalId}?tab=health` : null;
    }
    case 'ORG_VERIFICATION':
      // Approved, rejected or revoked: the status screen says which and what to do next.
      return '/profile/organization';
    default:
      return null;
  }
}
