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
  lastSeenAt: z.iso.datetime(),
  /**
   * Exact by design while the alert is ACTIVE (PLAN §2; the form warns the owner). Null for
   * everyone but the owner once it is resolved (a FOUND alert stays readable, decision 50).
   */
  lastSeenLocation: latLngSchema.nullable(),
  description: z.string().nullable(),
  /** Null when there is none, and for everyone but the owner once the alert is resolved. */
  rewardCents: z.number().int().nullable(),
  animal: alertAnimalSchema,
  photos: z.array(photoSchema),
  owner: publicUserSchema,
  sightingsCount: z.number().int(),
  /** Non-dismissed matches; only meaningful (non-zero) for the owner. */
  matchesCount: z.number().int(),
  /**
   * Owner only: how many people nearby were told when the alert went out (their alert zone
   * covered the last-seen point). Null for others and until that fan-out has run.
   */
  notifiedCount: z.number().int().nullable(),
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
  /**
   * false: sent without a location ("have it" / collar find); `location` is then the alert's
   * last-seen point as a placeholder and is never drawn on the trail or the map.
   */
  locationProvided: z.boolean(),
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

/** A sighting's `seenAt` may be this far ahead of the server clock (phone clock skew). */
export const SIGHTING_FUTURE_TOLERANCE_MS = 5 * 60_000;
/**
 * ...and this far before the alert's `lastSeenAt`: the alert form defaults `lastSeenAt` to
 * "now" and owners often publish days after the animal went missing, so the reported time can
 * be well after the real loss. Seven days still keeps old, unrelated dates out of the trail.
 */
export const SIGHTING_BEFORE_LOSS_TOLERANCE_MS = 7 * 86_400_000;

/**
 * Why a sighting's `seenAt` is out of range — `SEEN_AT_IN_FUTURE` (more than 5 min ahead of
 * `now`) or `SEEN_AT_BEFORE_LOSS` (over 7 days before the alert's `lastSeenAt`) — or null.
 * Pure, so the API, the web form and the app give the same answer.
 */
export function sightingSeenAtError(
  seenAt: Date | string,
  lastSeenAt: Date | string | null,
  now: number = Date.now(),
): 'SEEN_AT_IN_FUTURE' | 'SEEN_AT_BEFORE_LOSS' | null {
  const at = new Date(seenAt).getTime();
  if (Number.isNaN(at)) return null;
  if (at > now + SIGHTING_FUTURE_TOLERANCE_MS) return 'SEEN_AT_IN_FUTURE';
  if (lastSeenAt !== null) {
    const lost = new Date(lastSeenAt).getTime();
    if (!Number.isNaN(lost) && at < lost - SIGHTING_BEFORE_LOSS_TOLERANCE_MS) {
      return 'SEEN_AT_BEFORE_LOSS';
    }
  }
  return null;
}

/** Client-side mirror of the API's future bound (the lower bound needs the alert). */
const seenAtNotInFuture = (body: { seenAt: string }) =>
  sightingSeenAtError(body.seenAt, null) === null;
const SEEN_AT_IN_FUTURE_ISSUE = { message: 'SEEN_AT_IN_FUTURE', path: ['seenAt'] };

const createSightingBodyShape = z.object({
  seenAt: z.iso.datetime(),
  location: latLngSchema,
  note: z.string().trim().max(SIGHTING_NOTE_MAX).nullable().optional(),
  photoId: z.uuid().nullable().optional(),
});
/**
 * Signed-in "Vi este animal" (`kind` SEEN, the default) or "Está comigo" (`kind` HAVE_IT,
 * private to the alert owner, who gets a HAVE_IT push). `contactPhone` is only kept on a
 * HAVE_IT (ignored on SEEN) and only the alert owner ever sees it.
 */
export const createSightingBodySchema = createSightingBodyShape
  .extend({
    kind: z.enum(SIGHTING_KIND).optional(),
    contactPhone: phoneSchema.nullable().optional(),
  })
  .refine(seenAtNotInFuture, SEEN_AT_IN_FUTURE_ISSUE);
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
export const publicSightingBodySchema = createSightingBodyShape
  .omit({ photoId: true })
  .extend({
    website: z.string().max(200).optional(),
  })
  .refine(seenAtNotInFuture, SEEN_AT_IN_FUTURE_ISSUE);
export type PublicSightingBody = z.input<typeof publicSightingBodySchema>;

/**
 * Shortest message that counts as a way back to an anonymous finder when they leave no phone
 * (e.g. "Está comigo no café da esquina"): the owner can't chat with someone without an account.
 */
export const ANONYMOUS_CONTACT_MESSAGE_MIN = 10;

/**
 * Whether an anonymous "have it" / collar find leaves the owner a way back: a phone, or a
 * message of at least ANONYMOUS_CONTACT_MESSAGE_MIN characters. Signed-in finders are exempt
 * (the owner can message them in the app). Pure, so the API and the web agree.
 */
export function hasAnonymousContact(
  message: string | null | undefined,
  contactPhone: string | null | undefined,
): boolean {
  return !!contactPhone?.trim() || (message?.trim().length ?? 0) >= ANONYMOUS_CONTACT_MESSAGE_MIN;
}

/** Zod issue of the rule above: its message is the API error code (`CONTACT_REQUIRED`). */
export const CONTACT_REQUIRED_ISSUE = { message: 'CONTACT_REQUIRED', path: ['contactPhone'] };

/**
 * Anonymous "Encontrei este animal". Without `location` the alert's last-seen point is used.
 * `contactPhone` is only ever shown to the alert owner; without it the note needs at least
 * ANONYMOUS_CONTACT_MESSAGE_MIN characters (`CONTACT_REQUIRED`). `website` is a honeypot.
 */
export const publicHaveItBodySchema = z
  .object({
    note: z.string().trim().min(3).max(SIGHTING_NOTE_MAX),
    contactPhone: phoneSchema.nullable().optional(),
    location: latLngSchema.nullable().optional(),
    website: z.string().max(200).optional(),
  })
  .refine((b) => hasAnonymousContact(b.note, b.contactPhone), CONTACT_REQUIRED_ISSUE);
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
  SEEN_AT_IN_FUTURE: 'SEEN_AT_IN_FUTURE',
  SEEN_AT_BEFORE_LOSS: 'SEEN_AT_BEFORE_LOSS',
} as const;
