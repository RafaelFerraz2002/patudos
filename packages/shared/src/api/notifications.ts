import { z } from 'zod';
import { DEVICE_PLATFORMS, NOTIFICATION_TYPES } from '../enums.js';
import { cursorPageSchema } from './pagination.js';
import { latLngSchema } from './social.js';

export const ALERT_ZONE_RADIUS_M = { min: 1000, max: 20000, default: 5000 } as const;

/** The viewer's own alert zone; `location` is the stored (already shifted ~200 m) point. */
export const alertZoneSchema = z.object({
  location: latLngSchema,
  radiusM: z.number().int(),
  enabled: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type AlertZone = z.infer<typeof alertZoneSchema>;
export const alertZoneResponseSchema = z.object({ zone: alertZoneSchema.nullable() });

/** Without `location` the stored point is kept (required when there is no zone yet). */
export const putAlertZoneBodySchema = z.object({
  location: latLngSchema.optional(),
  radiusM: z.number().int().min(ALERT_ZONE_RADIUS_M.min).max(ALERT_ZONE_RADIUS_M.max),
  enabled: z.boolean().default(true),
});
export type PutAlertZoneBody = z.input<typeof putAlertZoneBodySchema>;

export const registerDeviceBodySchema = z.object({
  expoPushToken: z.string().min(10).max(200),
  platform: z.enum(DEVICE_PLATFORMS),
});
export type RegisterDeviceBody = z.input<typeof registerDeviceBodySchema>;

/** `payload` shape per type is documented on NOTIFICATION_TYPES. */
export const notificationSchema = z.object({
  id: z.uuid(),
  type: z.enum(NOTIFICATION_TYPES),
  payload: z.record(z.string(), z.unknown()),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Notification = z.infer<typeof notificationSchema>;
export const notificationPageSchema = cursorPageSchema(notificationSchema).extend({
  unreadCount: z.number().int(),
});

/** Without `ids`, marks every notification as read. */
export const markNotificationsReadBodySchema = z.object({
  ids: z.array(z.uuid()).max(100).optional(),
});
export const unreadCountSchema = z.object({ unreadCount: z.number().int() });
