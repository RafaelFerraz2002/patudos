import {
  alertZoneResponseSchema,
  notificationPageSchema,
  type PutAlertZoneBody,
  type RegisterDeviceBody,
  unreadCountSchema,
} from '@patudos/shared';
import { authedFetch } from './authed-fetch';
import { withQuery } from './posts';

export const notificationsApi = {
  list: (cursor?: string) =>
    authedFetch(withQuery('/v1/me/notifications', { cursor }), {
      schema: notificationPageSchema,
    }),
  /** Without `ids` every notification is marked read; resolves with the new unread count. */
  markRead: (ids?: string[]) =>
    authedFetch('/v1/me/notifications/read', {
      method: 'POST',
      body: ids ? { ids } : {},
      schema: unreadCountSchema,
    }),
  unreadCount: () =>
    authedFetch('/v1/me/notifications/unread-count', { schema: unreadCountSchema }),
  registerDevice: (body: RegisterDeviceBody) =>
    authedFetch('/v1/me/devices', { method: 'POST', body }),
  /** Expo tokens look like `ExponentPushToken[…]`, so the path segment must be encoded. */
  unregisterDevice: (token: string) =>
    authedFetch(`/v1/me/devices/${encodeURIComponent(token)}`, { method: 'DELETE' }),
  getZone: () => authedFetch('/v1/me/alert-zone', { schema: alertZoneResponseSchema }),
  putZone: (body: PutAlertZoneBody) =>
    authedFetch('/v1/me/alert-zone', { method: 'PUT', body, schema: alertZoneResponseSchema }),
};
