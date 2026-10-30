// Domain enums shared by API, mobile and web. Keep in sync with prisma/schema.prisma.
export const SPECIES = ['DOG', 'CAT', 'OTHER'] as const;
export type Species = (typeof SPECIES)[number];

export const SEX = ['MALE', 'FEMALE', 'UNKNOWN'] as const;
export type Sex = (typeof SEX)[number];

export const SIZE = ['SMALL', 'MEDIUM', 'LARGE'] as const;
export type Size = (typeof SIZE)[number];

export const COLORS = [
  'BLACK',
  'WHITE',
  'BROWN',
  'GREY',
  'GOLDEN',
  'CREAM',
  'ORANGE',
  'BRINDLE',
  'TRICOLOR',
  'SPOTTED',
] as const;
export type Color = (typeof COLORS)[number];

export const LOCALES = ['pt-PT', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'pt-PT';

export const ALERT_STATUS = ['ACTIVE', 'FOUND', 'CANCELLED'] as const;
export type AlertStatus = (typeof ALERT_STATUS)[number];

export const FOUND_REPORT_STATUS = ['OPEN', 'REUNITED', 'CLOSED'] as const;
export type FoundReportStatus = (typeof FOUND_REPORT_STATUS)[number];

export const CUSTODY = ['WITH_ME', 'SEEN_ON_STREET'] as const;
export type Custody = (typeof CUSTODY)[number];

export const SIGHTING_KIND = ['SEEN', 'HAVE_IT'] as const;
export type SightingKind = (typeof SIGHTING_KIND)[number];

export const CONVERSATION_CONTEXT = ['ALERT', 'FOUND_REPORT', 'QR_SCAN'] as const;
export type ConversationContext = (typeof CONVERSATION_CONTEXT)[number];

/**
 * In-app notification types and the `payload` each one carries:
 * - `ALERT_NEARBY` `{ alertId, animalName, species, distanceKm }`
 * - `FOUND_NEARBY` `{ foundReportId, species, distanceKm }`
 * - `SIGHTING` `{ alertId, sightingId, animalName }`
 * - `HAVE_IT` `{ alertId, sightingId, animalName }`
 * - `MATCH` `{ matchId, alertId, foundReportId, score, animalName, side }` — `side` is the
 *   recipient's side of the match: `'ALERT'` for the alert owner, `'FOUND'` for the finder
 *   (rows written before it existed have no `side`; treat them as `'ALERT'`)
 * - `MESSAGE` `{ conversationId, fromUserId, fromName, preview }`
 * - `QR_SCAN` `{ animalId, scanId, animalName, hasContact }` — someone sent "I found this
 *   animal" from the collar QR page; `hasContact` is true only when the finder left a contact
 *   phone (a signed-in scanner can be messaged from the scan either way); plus
 *   `{ alertId, sightingId }` when the animal had an ACTIVE alert (the find is also a HAVE_IT
 *   sighting on it)
 * - `ORG_VERIFICATION` `{ organizationId, name, status, reason }` — an admin approved
 *   (`status: 'VERIFIED'`, `reason: null`) or rejected/revoked (`status: 'REJECTED'`, `reason`
 *   is the admin's text) the recipient's organization request; `name` is the organization name
 * - `HEALTH_REMINDER` `{ animalId, animalName, items: [{ entryId, type, title, dueOn, milestone }],
 *   moreCount }` — health booklet reminder, at most one per animal per day; `dueOn` is the
 *   entry's `nextDueAt` (`YYYY-MM-DD`), `milestone` `EARLY` (7 days before) or `DUE`; at most 5
 *   items (DUE first), `moreCount` the rest. The text is built when shown (healthReminderText)
 */
export const NOTIFICATION_TYPES = [
  'ALERT_NEARBY',
  'FOUND_NEARBY',
  'SIGHTING',
  'HAVE_IT',
  'MATCH',
  'MESSAGE',
  'QR_SCAN',
  'ORG_VERIFICATION',
  'HEALTH_REMINDER',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** `ORG`: a verified organization (shelter, vet…) at its exact, public address. */
export const MAP_ITEM_TYPES = ['ALERT', 'FOUND', 'SIGHTING', 'ORG'] as const;
export type MapItemType = (typeof MAP_ITEM_TYPES)[number];

export const DEVICE_PLATFORMS = ['android', 'ios'] as const;

/** PERSONAL, or ORGANIZATION while the account has an organization request (any status). */
export const ACCOUNT_TYPES = ['PERSONAL', 'ORGANIZATION'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ORGANIZATION_KINDS = ['SHELTER', 'ASSOCIATION', 'VET', 'MUNICIPAL_KENNEL'] as const;
export type OrganizationKind = (typeof ORGANIZATION_KINDS)[number];

export const ORGANIZATION_VERIFICATION_STATUS = ['PENDING', 'VERIFIED', 'REJECTED'] as const;
export type OrganizationVerificationStatus = (typeof ORGANIZATION_VERIFICATION_STATUS)[number];

/** Kind of a place in "Leva-o a um veterinário" (found-animal guidance). */
export const PLACE_KINDS = ['VET', 'SHELTER', 'KENNEL'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** Where a nearby place comes from: an OpenStreetMap import or a verified organization. */
export const PLACE_SOURCES = ['OSM', 'ORG'] as const;
export type PlaceSource = (typeof PLACE_SOURCES)[number];

/** Kinds of health booklet entry (owner-only). */
export const HEALTH_ENTRY_TYPES = [
  'VACCINE',
  'DEWORMING_INTERNAL',
  'DEWORMING_EXTERNAL',
  'VET_VISIT',
  'MEDICATION',
  'WEIGHT',
] as const;
export type HealthEntryType = (typeof HEALTH_ENTRY_TYPES)[number];
