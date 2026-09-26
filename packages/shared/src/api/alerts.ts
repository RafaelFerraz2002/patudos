import { z } from 'zod';
import { ALERT_STATUS, COLORS, SEX, SIGHTING_KIND, SIZE, SPECIES } from '../enums.js';
import { breedSchema } from './animals.js';
import { phoneSchema } from './auth.js';
import { photoSchema } from './media.js';
import { cursorPageSchema } from './pagination.js';
import { latLngSchema, nearbyFeedQuerySchema } from './social.js';
import { publicUserSchema } from './users.js';

export const ALERT_DESCRIPTION_MAX = 1000;
export const SIGHTING_NOTE_MAX = 500;
export const ALERT_REWARD_MAX_CENTS = 1_000_000;
export const ALERT_MAX_LAST_SEEN_AGE_DAYS = 365;

export const alertAnimalSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  species: z.enum(SPECIES),
  breed: breedSchema.nullable(),
  sex: z.enum(SEX),
  size: z.enum(SIZE),
  colors: z.array(z.enum(COLORS)),
  distinctiveMarks: z.string().nullable(),
  publicSlug: z.string(),
});

export const alertSchema = z.object({
  id: z.uuid(),
  publicSlug: z.string(),
  status: z.enum(ALERT_STATUS),
  /** Exact by design (PLAN §2); the form warns the owner. */
  lastSeenAt: z.iso.datetime(),
  lastSeenLocation: latLngSchema,
  description: z.string().nullable(),
  rewardCents: z.number().int().nullable(),
  animal: alertAnimalSchema,
  photos: z.array(photoSchema),
  owner: publicUserSchema,
  sightingsCount: z.number().int(),
  /** Non-dismissed matches; only meaningful (non-zero) for the owner. */
  matchesCount: z.number().int(),
  isMine: z.boolean(),
  /** Link to the public web page of the alert; always present (anyone can share it). */
  shareUrl: z.string(),
  resolvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  distanceKm: z.number().optional(),
});
export type Alert = z.infer<typeof alertSchema>;
export const alertPageSchema = cursorPageSchema(alertSchema);

export const createAlertBodySchema = z.object({
  animalId: z.uuid(),
  lastSeenAt: z.iso.datetime(),
  lastSeenLocation: latLngSchema,
  description: z.string().trim().max(ALERT_DESCRIPTION_MAX).nullable().optional(),
  rewardCents: z.number().int().min(0).max(ALERT_REWARD_MAX_CENTS).nullable().optional(),
});
export type CreateAlertBody = z.input<typeof createAlertBodySchema>;
export const updateAlertBodySchema = createAlertBodySchema.omit({ animalId: true }).partial();
export type UpdateAlertBody = z.input<typeof updateAlertBodySchema>;

export const markAlertFoundBodySchema = z.object({
  /** When true the API publishes a REUNION post with the alert photos. */
  createPost: z.boolean().default(false),
  caption: z.string().trim().max(2000).optional(),
});
export const markAlertFoundResponseSchema = z.object({
  alert: alertSchema,
  reunionPostId: z.uuid().nullable(),
});

/**
 * Query of the nearby alert and found-report lists (`lat`, `lng`, `radiusKm` within
 * NEARBY_RADIUS_KM, `cursor`, `limit`) — the same shape as the nearby posts feed.
 */
export const nearbyQuerySchema = nearbyFeedQuerySchema;
export type NearbyQuery = z.input<typeof nearbyQuerySchema>;

export const sightingSchema = z.object({
  id: z.uuid(),
  alertId: z.uuid(),
  kind: z.enum(SIGHTING_KIND),
  seenAt: z.iso.datetime(),
  /** Exact for the alert owner; fuzzed ~100–300 m for everyone else (`approximate: true`). */
  location: latLngSchema,
  approximate: z.boolean(),
  note: z.string().nullable(),
  photo: photoSchema.nullable(),
  /** null = anonymous (web). */
  reporter: publicUserSchema.nullable(),
  /** Only present for the alert owner on HAVE_IT sightings. */
  contactPhone: z.string().nullable().optional(),
  createdAt: z.iso.datetime(),
});
export type Sighting = z.infer<typeof sightingSchema>;
export const sightingPageSchema = cursorPageSchema(sightingSchema);

export const createSightingBodySchema = z.object({
  seenAt: z.iso.datetime(),
  location: latLngSchema,
  note: z.string().trim().max(SIGHTING_NOTE_MAX).nullable().optional(),
  photoId: z.uuid().nullable().optional(),
});
export type CreateSightingBody = z.input<typeof createSightingBodySchema>;

// ---------- public (web, anonymous) ----------

/** `GET /public/alerts/:slug`: the alert (ACTIVE or FOUND) plus its latest sightings (approximate). */
export const publicAlertSchema = alertSchema.extend({
  sightings: z.array(sightingSchema),
});
export type PublicAlert = z.infer<typeof publicAlertSchema>;

/**
 * Anonymous "Vi este animal" (no photo: anonymous callers cannot upload). `website` is a
 * honeypot: humans never fill it.
 */
export const publicSightingBodySchema = createSightingBodySchema.omit({ photoId: true }).extend({
  website: z.string().max(200).optional(),
});
export type PublicSightingBody = z.input<typeof publicSightingBodySchema>;

/**
 * Anonymous "Encontrei este animal". Without `location` the alert's last-seen point is used.
 * `contactPhone` is only ever shown to the alert owner. `website` is a honeypot.
 */
export const publicHaveItBodySchema = z.object({
  note: z.string().trim().min(3).max(SIGHTING_NOTE_MAX),
  contactPhone: phoneSchema.nullable().optional(),
  location: latLngSchema.nullable().optional(),
  website: z.string().max(200).optional(),
});
export type PublicHaveItBody = z.input<typeof publicHaveItBodySchema>;

export const publicSightingCreatedSchema = z.object({ id: z.uuid() });
export type PublicSightingCreated = z.infer<typeof publicSightingCreatedSchema>;

export const ALERT_ERROR_CODES = {
  ALERT_NOT_FOUND: 'ALERT_NOT_FOUND',
  ALERT_NOT_ACTIVE: 'ALERT_NOT_ACTIVE',
  ALERT_ALREADY_ACTIVE: 'ALERT_ALREADY_ACTIVE',
  SIGHTING_NOT_FOUND: 'SIGHTING_NOT_FOUND',
  CANNOT_SIGHT_OWN_ALERT: 'CANNOT_SIGHT_OWN_ALERT',
  LAST_SEEN_IN_FUTURE: 'LAST_SEEN_IN_FUTURE',
} as const;
