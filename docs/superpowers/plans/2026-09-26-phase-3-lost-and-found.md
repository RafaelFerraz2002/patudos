# Phase 3 — Perdidos & Achados Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the full lost-and-found vertical slice: lost alerts, sightings, found reports, rules-based matching, alert zones with proximity push, in-app chat, the map screen, an offline outbox, the public web alert page and the A4 poster PDF.

**Architecture:** New NestJS modules (`alerts`, `found`, `matching`, `notifications`, `chat`, `map`, `public`) on the existing modular monolith; pure matching rules and all contracts (zod + i18n) in `packages/shared`; mobile screens under Expo Router with TanStack Query and a Zustand outbox; the Next.js public page `/a/[slug]` server-renders from `/v1/public/*` and proxies anonymous form posts through route handlers.

**Tech Stack:** NestJS 12 (ESM), Prisma 7 + PostGIS, class-validator, Vitest + Supertest; Expo SDK 57, react-native-maps, supercluster, expo-notifications, NetInfo + AsyncStorage; Next.js 16 App Router, Leaflet + OSM, next/og; pdfkit + qrcode; expo-server-sdk; @nestjs/schedule.

**Spec:** `PLAN.md` §1–§6 and §7 "Fase 3" (repo root), plus `CLAUDE.md` conventions. Both travel with this plan; read them first.

**Language note:** this working plan is in English because the executing agents read it; project docs (PLAN.md, CLAUDE.md) stay in Portuguese, UI copy is pt-PT via i18n.

## Global Constraints

- pnpm 10 workspaces, `node-linker=hoisted`, Turborepo; Node ≥ 22; TypeScript ~6.0.3 everywhere.
- API: ESM imports with `.js` extension; injected classes imported as values (never `import type`); controllers thin, logic in services; one module per domain.
- API errors: `throw new AppError(code, status, message, details?)`; validation → 422 `VALIDATION_ERROR`.
- Every list uses cursor pagination `(createdAt DESC, id DESC)` via `common/pagination/cursor.ts` (`CursorQueryDto`, `decodeCursor`, `cursorWhere`, `cursorOrderBy`, `toPage`).
- Geo SQL only in `*.geo.repository.ts`, parameterised `$queryRaw` / `$executeRaw` (never `$queryRawUnsafe`).
- Output DTOs explicit (never Prisma entities). `microchip`, `email`, `phone` and exact locations of found reports / sightings only in DTOs for the entitled viewer.
- Authorization always in the backend; foreign resources answer 404 (never leak existence); each resource gets an e2e test for foreign access.
- Rate limits per route via helpers that read `THROTTLE_*_LIMIT` at class-definition time; every new variable goes to `config/env.ts`, `apps/api/.env.example` and `test/e2e-env.ts` (set to `100000` in e2e).
- Emergency creations (`POST /alerts`, `POST /alerts/:id/sightings`, `POST /found-reports`) accept `Idempotency-Key` (UUID) and return the existing resource on replay.
- Push and matching run in-process after the response (`setImmediate` + try/catch + log). No queues.
- Mobile: server state only in TanStack Query; Zustand only for session, outbox and preferences; `apiFetch`/`authedFetch` are the only API access points; touch targets ≥ 44 pt (`MIN_TOUCH`); `accessibilityLabel` on every icon; every screen has empty/loading/error states via `StateView`; location requested only when needed with a pt-PT explanation first (`LocationCard`); Expo deps added with `pnpm --filter mobile exec expo install <pkg>`.
- i18n: no literal UI strings in components; keys live in `packages/shared/src/i18n/<locale>/*.ts`; `en` must have exactly the keys of `pt-PT` (compile-time `DeepStringify` + `i18n.test.ts`). Rebuild shared after editing (`pnpm --filter @patudos/shared build`).
- Web: only public pages; the browser never talks to the API directly (server components + route handlers using `API_URL`).
- Commits: Conventional Commits in English; at the end of the phase `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` green and `docker compose up --build` from scratch working.
- Secrets never in the repo (`google-services.json`, Google Maps key stay out of git).

## Review Focus

1. **Replayed emergency POST with the same `Idempotency-Key` but a different body** — must return the original resource (200) and never create a second row (Task 3, 4 tests).
2. **Anonymous web sighting with the honeypot filled or from an IP over the hourly limit** — must be silently accepted (204, nothing stored) for the honeypot and 429 `RATE_LIMITED` for the IP limit (Task 7 tests).
3. **Alert zone saved 50 times with the same exact point** — the stored fuzzed point must be identical every time (deterministic + grid), so averaging never reveals the home (Task 5 test).
4. **A user blocked by the alert owner** — cannot open a conversation, post a sighting on that alert, or receive proximity pushes about it (Tasks 3, 5, 6 tests).
5. **Chat message to a conversation whose other user deleted their account** — listing still works with `other: null`, sending returns 404 `CONVERSATION_NOT_FOUND` rather than 500 (Task 6 test).

---

## File Structure (what gets created / modified)

**packages/shared**

- Create `src/api/alerts.ts` (alert + sighting schemas, error codes), `src/api/found-reports.ts`, `src/api/matches.ts`, `src/api/chat.ts`, `src/api/notifications.ts` (alert zone, devices, notifications), `src/api/map.ts`.
- Create `src/matching/rules-v1.ts`, `src/matching/rules-v1.test.ts`, `src/matching/index.ts`; export from `src/index.ts`.
- Modify `src/enums.ts` (new enums), `src/api/moderation.ts` (report target types), `src/index.ts`.
- i18n: create `src/i18n/{pt-PT,en}/lost-found.ts`, `chat.ts`, `notifications.ts`; move `lostFound` and `map` keys out of `common.ts` into `lost-found.ts`; register in both `index.ts`.

**apps/api**

- `prisma/schema.prisma` + migration `20260926180000_phase3_lost_found`.
- `src/common/geo.ts` (moved from `posts/geo.ts`, which re-exports), `src/common/idempotency.ts`, `src/common/throttle.ts` (new helpers), `src/common/client-ip.ts`.
- Modules: `src/notifications/*`, `src/alerts/*`, `src/found/*`, `src/matching/*`, `src/chat/*`, `src/map/*`, `src/public/*`, `src/pdf/*`.
- Modify `src/app.module.ts`, `src/app.setup.ts` (trust proxy), `src/config/env.ts`, `src/moderation/reports.service.ts`, `src/users/users.service.ts` (export), `src/posts/posts.service.ts` (REUNION post creation helper), `prisma/seed.ts` + `prisma/data/seed-lost-found.ts`.
- Tests: `src/**/*.spec.ts` for pure logic; `test/alerts.e2e-spec.ts`, `test/found-matching.e2e-spec.ts`, `test/notifications.e2e-spec.ts`, `test/chat.e2e-spec.ts`, `test/map-public.e2e-spec.ts`, `test/privacy.e2e-spec.ts`; extend `test/helpers.ts`.

**apps/mobile**

- `src/api/{alerts,found,matches,chat,notifications,map}.ts`; `src/offline/{outbox-store,outbox-runner,outbox-photos}.ts`; `src/notifications/{push,use-push-registration,handle-notification}.ts`; `src/features/{alerts,found,chat,map,zone,notifications}/*`.
- Routes: `app/alerts/new.tsx`, `app/alerts/[id]/index.tsx`, `app/alerts/[id]/sighting.tsx`, `app/alerts/[id]/matches.tsx`, `app/found/new.tsx`, `app/found/[id]/index.tsx`, `app/found/[id]/matches.tsx`, `app/chat/index.tsx`, `app/chat/[id].tsx`, `app/profile/alert-zone.tsx`, `app/notifications.tsx`; rewrite `app/(tabs)/lost-found.tsx`, `app/(tabs)/map.tsx`; modify `app/_layout.tsx` (outbox + push bootstrap), `app/(tabs)/index.tsx` (bell), `app/(tabs)/profile.tsx` (rows), `app.config.ts`, `package.json` (jest transformIgnorePatterns).

**apps/web**

- `src/app/a/[slug]/page.tsx`, `opengraph-image.tsx`, `poster.pdf/route.ts`, `src/app/api/alerts/[slug]/{sightings,have-it}/route.ts`, `src/components/{AlertMap,SightingForm,HaveItForm,ShareButtons,PhotoStrip}.tsx`, `src/lib/{api.ts (+apiPost), i18n.ts}`, `public/.gitkeep`, `next.config.ts` (images), `package.json` (leaflet, react-leaflet, vitest).

---

### Task 1: Shared contracts, matching rules and i18n

**Files:**

- Modify: `packages/shared/src/enums.ts`, `packages/shared/src/index.ts`, `packages/shared/src/api/moderation.ts`
- Create: `packages/shared/src/api/alerts.ts`, `found-reports.ts`, `matches.ts`, `chat.ts`, `notifications.ts`, `map.ts`
- Create: `packages/shared/src/matching/rules-v1.ts`, `rules-v1.test.ts`, `index.ts`
- Create: `packages/shared/src/i18n/pt-PT/lost-found.ts`, `chat.ts`, `notifications.ts` and the `en` twins; modify both `index.ts` and both `common.ts`
- Test: `packages/shared/src/matching/rules-v1.test.ts`, existing `src/i18n/i18n.test.ts`

**Interfaces:**

- Consumes: `latLngSchema`, `photoSchema`, `photoVariantSchema`, `publicUserSchema`, `animalSummarySchema`, `cursorPageSchema`, `phoneSchema`, existing enums.
- Produces (used by every later task): everything below, exported from `@patudos/shared`.

- [ ] **Step 1: Enums** — append to `src/enums.ts`:

```ts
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
export const NOTIFICATION_TYPES = [
  'ALERT_NEARBY',
  'FOUND_NEARBY',
  'SIGHTING',
  'HAVE_IT',
  'MATCH',
  'MESSAGE',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const MAP_ITEM_TYPES = ['ALERT', 'FOUND', 'SIGHTING'] as const;
export type MapItemType = (typeof MAP_ITEM_TYPES)[number];
export const DEVICE_PLATFORMS = ['android', 'ios'] as const;
```

In `src/api/moderation.ts` change `REPORT_TARGET_TYPES` to `['POST','COMMENT','USER','ANIMAL','ALERT','SIGHTING','FOUND_REPORT'] as const`.

- [ ] **Step 2: `src/api/alerts.ts`**

```ts
import { z } from 'zod';
import { ALERT_STATUS, COLORS, SEX, SIGHTING_KIND, SIZE, SPECIES } from '../enums.js';
import { breedSchema } from './animals.js';
import { photoSchema } from './media.js';
import { cursorPageSchema } from './pagination.js';
import { latLngSchema } from './social.js';
import { publicUserSchema } from './users.js';

export const ALERT_DESCRIPTION_MAX = 1000;
export const SIGHTING_NOTE_MAX = 500;
export const ALERT_REWARD_MAX_CENTS = 1_000_000;
/** Radius options (km) for nearby alert/found lists; server clamps to NEARBY_RADIUS_KM. */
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
  /** Set when the viewer is the owner; the public web page shares this link. */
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

export const nearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(1).max(50).default(10),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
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

export const ALERT_ERROR_CODES = {
  ALERT_NOT_FOUND: 'ALERT_NOT_FOUND',
  ALERT_NOT_ACTIVE: 'ALERT_NOT_ACTIVE',
  ALERT_ALREADY_ACTIVE: 'ALERT_ALREADY_ACTIVE',
  SIGHTING_NOT_FOUND: 'SIGHTING_NOT_FOUND',
  CANNOT_SIGHT_OWN_ALERT: 'CANNOT_SIGHT_OWN_ALERT',
  LAST_SEEN_IN_FUTURE: 'LAST_SEEN_IN_FUTURE',
} as const;
```

- [ ] **Step 3: `src/api/found-reports.ts`**

```ts
export const FOUND_MAX_PHOTOS = 5;
export const FOUND_NOTE_MAX = 1000;
export const foundReportSchema = z.object({
  id: z.uuid(),
  status: z.enum(FOUND_REPORT_STATUS),
  species: z.enum(SPECIES),
  size: z.enum(SIZE),
  colors: z.array(z.enum(COLORS)),
  sex: z.enum(SEX),
  custody: z.enum(CUSTODY),
  note: z.string().nullable(),
  /** Exact for the reporter and for owners of an alert matched to this report; else fuzzed. */
  location: latLngSchema,
  approximate: z.boolean(),
  foundAt: z.iso.datetime(),
  photos: z.array(photoSchema),
  reporter: publicUserSchema,
  isMine: z.boolean(),
  matchesCount: z.number().int(),
  resolvedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  distanceKm: z.number().optional(),
});
export type FoundReport = z.infer<typeof foundReportSchema>;
export const foundReportPageSchema = cursorPageSchema(foundReportSchema);
export const createFoundReportBodySchema = z.object({
  species: z.enum(SPECIES),
  size: z.enum(SIZE),
  colors: z.array(z.enum(COLORS)).min(1).max(4),
  sex: z.enum(SEX),
  custody: z.enum(CUSTODY),
  note: z.string().trim().max(FOUND_NOTE_MAX).nullable().optional(),
  location: latLngSchema,
  foundAt: z.iso.datetime(),
  photoIds: z.array(z.uuid()).max(FOUND_MAX_PHOTOS).default([]),
});
export type CreateFoundReportBody = z.input<typeof createFoundReportBodySchema>;
export const updateFoundReportBodySchema = z.object({
  status: z.enum(['REUNITED', 'CLOSED']).optional(),
  note: z.string().trim().max(FOUND_NOTE_MAX).nullable().optional(),
});
export const FOUND_ERROR_CODES = {
  FOUND_REPORT_NOT_FOUND: 'FOUND_REPORT_NOT_FOUND',
  FOUND_REPORT_NOT_OPEN: 'FOUND_REPORT_NOT_OPEN',
  FOUND_AT_IN_FUTURE: 'FOUND_AT_IN_FUTURE',
} as const;
```

- [ ] **Step 4: `src/api/matches.ts`**

```ts
export const MATCH_REASON_CODES = [
  'SAME_SPECIES',
  'DISTANCE',
  'TIME',
  'SAME_SIZE',
  'SIMILAR_SIZE',
  'COLORS_MATCH',
  'COLORS_PARTIAL',
  'SAME_SEX',
] as const;
export const matchReasonSchema = z.object({
  code: z.enum(MATCH_REASON_CODES),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});
export const matchSchema = z.object({
  id: z.uuid(),
  alertId: z.uuid(),
  foundReportId: z.uuid(),
  strategy: z.string(),
  score: z.number().int().min(0).max(100),
  reasons: z.array(matchReasonSchema),
  dismissedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  /** Embedded counterpart: the alert's matches embed the found report and vice-versa. */
  alert: alertSchema.optional(),
  foundReport: foundReportSchema.optional(),
});
export type Match = z.infer<typeof matchSchema>;
export const matchPageSchema = cursorPageSchema(matchSchema);
/** Response of POST /found-reports: the report plus the matches computed synchronously. */
export const createFoundReportResponseSchema = z.object({
  report: foundReportSchema,
  matches: z.array(matchSchema),
});
export const MATCH_ERROR_CODES = { MATCH_NOT_FOUND: 'MATCH_NOT_FOUND' } as const;
```

- [ ] **Step 5: `src/api/chat.ts`**

```ts
export const MESSAGE_MAX = 2000;
export const messageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  senderId: z.uuid(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
});
export const conversationSchema = z.object({
  id: z.uuid(),
  contextType: z.enum(CONVERSATION_CONTEXT),
  contextId: z.uuid(),
  /** Animal name (alert) or species label key (found report) for the list row. */
  contextTitle: z.string(),
  contextThumb: photoVariantSchema.nullable(),
  /** The counterpart; null when that account was deleted. */
  other: publicUserSchema.nullable(),
  /** Counterpart contacts, present only when they opted in for this conversation. */
  otherContacts: z.object({ phone: z.string().nullable(), email: z.string().nullable() }),
  mySharing: z.object({ phone: z.boolean(), email: z.boolean() }),
  lastMessage: messageSchema.nullable(),
  unreadCount: z.number().int(),
  lastMessageAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Conversation = z.infer<typeof conversationSchema>;
export const conversationPageSchema = cursorPageSchema(conversationSchema);
export const messagePageSchema = cursorPageSchema(messageSchema);
export const createConversationBodySchema = z.object({
  contextType: z.enum(['ALERT', 'FOUND_REPORT']),
  contextId: z.uuid(),
});
export const sendMessageBodySchema = z.object({ body: z.string().trim().min(1).max(MESSAGE_MAX) });
export const updateSharingBodySchema = z.object({
  phone: z.boolean().optional(),
  email: z.boolean().optional(),
});
export const CHAT_ERROR_CODES = {
  CONVERSATION_NOT_FOUND: 'CONVERSATION_NOT_FOUND',
  CANNOT_CHAT_WITH_SELF: 'CANNOT_CHAT_WITH_SELF',
  CONTEXT_NOT_FOUND: 'CONTEXT_NOT_FOUND',
} as const;
```

- [ ] **Step 6: `src/api/notifications.ts`**

```ts
export const ALERT_ZONE_RADIUS_M = { min: 1000, max: 20000, default: 5000 } as const;
export const alertZoneSchema = z.object({
  location: latLngSchema,
  radiusM: z.number().int(),
  enabled: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export const alertZoneResponseSchema = z.object({ zone: alertZoneSchema.nullable() });
export const putAlertZoneBodySchema = z.object({
  location: latLngSchema,
  radiusM: z.number().int().min(ALERT_ZONE_RADIUS_M.min).max(ALERT_ZONE_RADIUS_M.max),
  enabled: z.boolean().default(true),
});
export const registerDeviceBodySchema = z.object({
  expoPushToken: z.string().min(10).max(200),
  platform: z.enum(DEVICE_PLATFORMS),
});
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
export const markNotificationsReadBodySchema = z.object({
  ids: z.array(z.uuid()).max(100).optional(),
});
export const unreadCountSchema = z.object({ unreadCount: z.number().int() });
```

Notification payloads (documented as JSDoc on `NOTIFICATION_TYPES`): `ALERT_NEARBY {alertId, animalName, species, distanceKm}`, `FOUND_NEARBY {foundReportId, species, distanceKm}`, `SIGHTING {alertId, sightingId, animalName}`, `HAVE_IT {alertId, sightingId, animalName}`, `MATCH {matchId, alertId, foundReportId, score, animalName}`, `MESSAGE {conversationId, fromName, preview}`.

- [ ] **Step 7: `src/api/map.ts`**

```ts
export const MAP_MAX_ITEMS = 500;
export const mapQuerySchema = z.object({
  /** "minLng,minLat,maxLng,maxLat" */
  bbox: z.string().regex(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/),
  species: z.enum(SPECIES).optional(),
  types: z.string().optional(), // csv of MAP_ITEM_TYPES; default all
  since: z.iso.datetime().optional(),
});
export const mapItemSchema = z.object({
  type: z.enum(MAP_ITEM_TYPES),
  id: z.uuid(),
  lat: z.number(),
  lng: z.number(),
  species: z.enum(SPECIES),
  title: z.string(),
  thumb: photoVariantSchema.nullable(),
  at: z.iso.datetime(),
  /** The alert a sighting belongs to (ALERT and SIGHTING items). */ alertId: z.uuid().nullable(),
});
export const mapResponseSchema = z.object({
  items: z.array(mapItemSchema),
  truncated: z.boolean(),
});
```

- [ ] **Step 8: Matching (`src/matching/rules-v1.ts`)** — pure, no I/O:

```ts
export const MATCH_STRATEGY_RULES_V1 = 'rules-v1';
export const MATCH_THRESHOLD = 40;
export const MATCH_MAX_DISTANCE_KM = 30;
export const MATCH_WINDOW_BEFORE_MS = 1 * 86_400_000;
export const MATCH_WINDOW_AFTER_MS = 60 * 86_400_000;
export interface MatchLostInput {
  species: Species;
  size: Size;
  colors: readonly Color[];
  sex: Sex;
  lastSeenAt: Date;
  lastSeenLocation: LatLng;
}
export interface MatchFoundInput {
  species: Species;
  size: Size;
  colors: readonly Color[];
  sex: Sex;
  foundAt: Date;
  location: LatLng;
}
export interface MatchReason {
  code: MatchReasonCode;
  params?: Record<string, string | number>;
}
export interface MatchResult {
  score: number;
  reasons: MatchReason[];
}
export function haversineKm(a: LatLng, b: LatLng): number; // copy of api geo helper, km
export function jaccard(a: readonly string[], b: readonly string[]): number; // 0 when both empty
export function sizeDistance(a: Size, b: Size): number; // index distance in SIZE
/** Returns null when a hard filter fails or the score is under MATCH_THRESHOLD. */
export function scoreMatch(lost: MatchLostInput, found: MatchFoundInput): MatchResult | null;
```

Scoring (all points rounded at the end, `Math.round`):

- species differ → null. `found.foundAt < lost.lastSeenAt − 1 day` or `> lastSeenAt + 60 days` → null. distance > 30 km → null. sex differ (both known) → null.
- distance: `35 * (1 − km/30)`; reason `DISTANCE {km: round1}`.
- time: `elapsedDays = max(0, (foundAt − lastSeenAt)/86400000)`; `20 * (1 − elapsedDays/60)`; reason `TIME {days: Math.round(elapsedDays)}`.
- size: same 15 → `SAME_SIZE`; adjacent 5 → `SIMILAR_SIZE`; else 0.
- colors: `20 * jaccard`; `COLORS_MATCH {shared}` when jaccard ≥ 0.5, `COLORS_PARTIAL {shared}` when 0 < jaccard < 0.5 (`shared` = count of common colours).
- sex: same known 10 → `SAME_SEX`; either UNKNOWN 5 (no reason).
- `SAME_SPECIES` always first reason. Score < 40 → null.

Tests (`rules-v1.test.ts`, Vitest, ≥ 20 cases): identical animal at same spot/time = 100; each hard filter (species, before window, after window, > 30 km, opposite sex); boundary values (exactly 30 km → 0 distance points but not excluded; exactly −1 day and +60 days included); distance decay midpoint (15 km → 17.5 → contributes 18 after rounding with others); time decay (30 days → 10); size adjacent vs opposite; jaccard 0/partial/full; unknown sex gives 5; threshold (a case landing at 39 → null, 40 → result); reasons list order and params; `jaccard([],[])===0`; `haversineKm(PORTO, LISBOA)` ≈ 274 ± 2.

- [ ] **Step 9: i18n** — create `lost-found.ts` (namespaces `lostFound`, `map`, `alerts`, `sightings`, `found`, `matches`, `poster`), `chat.ts` (`chat`), `notifications.ts` (`notifications`, `zone`) for pt-PT with real Portuguese copy, then `en`. Remove `lostFound` and `map` from both `common.ts` and spread the new files in both `index.ts` (`export const ptPT = { ...common, auth, animals, moderation, social, ...lostFound, chat, notifications } as const;` where `lostFound.ts` exports an object with keys `lostFound, map, alerts, sightings, found, matches, poster`). Required keys (mobile + web + API poster use them; add more freely):
  - `lostFound.{title,lostCta,foundCta,emptyTitle,emptyBody,myAlerts,nearby,myFound,seeAll,signInToCreate}`
  - `map.{title,filters,typeALERT,typeFOUND,typeSIGHTING,allSpecies,emptyTitle,emptyBody,locating,legend}`
  - `alerts.status.{ACTIVE:'Desaparecido',FOUND:'Encontrado',CANCELLED:'Cancelado'}`, `alerts.form.{title,animal,pickAnimal,lastSeenAt,lastSeenWhere,pinHint,homeWarning:'Se desapareceu em casa, marca a rua mais próxima — este ponto é público.',description,descriptionPlaceholder,reward,rewardPlaceholder,submit,submitting,queued,now,oneHourAgo,thisMorning,yesterday,customTime,errors.{animalId,lastSeenAt,lastSeenLocation,description,rewardCents,generic,ALERT_ALREADY_ACTIVE,LAST_SEEN_IN_FUTURE,NETWORK_QUEUED}}`, `alerts.detail.{lastSeen,reward,rewardValue:'{{amount}} € de recompensa',sightings,noSightings,markFound,cancel,share,poster,matches,matchesCount_one,matchesCount_other,iSawIt,contactOwner,report,foundTitle,foundBody,foundConfirm,foundShare,cancelTitle,cancelBody,cancelConfirm,shareText:'Ajuda a encontrar {{name}}! Desapareceu perto de {{place}}. {{url}}',trail,trailStep:'{{index}} · {{when}}',distance:'a {{km}} km',approximateLocation,copiedLink}`, `alerts.list.{empty,nearbyEmpty,radius:'{{km}} km'}`
  - `sightings.form.{title,seenAt,where,note,notePlaceholder,photo,submit,submitting,queued,anonymous,errors.*}`, `sightings.kind.{SEEN,HAVE_IT}`, `sightings.item.{anonymous,approximate,call}`
  - `found.form.{title,species,size,colors,sex,custody,custodyWITH_ME,custodySEEN_ON_STREET,where,foundAt,note,photos,submit,submitting,queued,errors.*}`, `found.status.{OPEN,REUNITED,CLOSED}`, `found.detail.{title,foundAt,custody,matches,noMatches,markReunited,close,contactReporter,report,approximateLocation}`, `found.list.{empty,nearbyEmpty}`
  - `matches.{title,empty,score:'{{score}}% de correspondência',dismiss,dismissed,open,immediateTitle:'Encontrámos {{count}} alertas parecidos',immediateNone,reasons.{SAME_SPECIES:'mesma espécie',DISTANCE:'a {{km}} km',TIME:'{{days}} dias depois',SAME_SIZE:'mesmo porte',SIMILAR_SIZE:'porte parecido',COLORS_MATCH:'cores iguais',COLORS_PARTIAL:'cores parecidas',SAME_SEX:'mesmo sexo'}}`
  - `poster.{missing:'DESAPARECIDO',lastSeen:'Visto pela última vez',reward:'Recompensa',scan:'Lê o código para ver o alerta e avisar o dono',contact:'Se o viste, avisa através da app Patudos',footer}`
  - `chat.{title,empty,emptyBody,scamWarning:'Atenção a burlas: nunca pagues adiantado nem partilhes dados bancários. O Patudos nunca pede pagamentos por mensagem.',placeholder,send,sharing,sharePhone,shareEmail,contacts,noContacts,deletedUser,about,aboutAlert:'Sobre o alerta de {{name}}',aboutFound:'Sobre um {{species}} encontrado',today,yesterday,report,block}`
  - `notifications.{title,empty,emptyBody,markAllRead,unread_one,unread_other,types.{ALERT_NEARBY:'{{animalName}} desapareceu a {{distanceKm}} km de ti',FOUND_NEARBY:'Um {{species}} foi encontrado a {{distanceKm}} km de ti',SIGHTING:'Alguém viu {{animalName}}',HAVE_IT:'Alguém diz ter {{animalName}}',MATCH:'Possível correspondência para {{animalName}} ({{score}}%)',MESSAGE:'{{fromName}}: {{preview}}'},pushTitle.{...same keys, short titles}}`
  - `zone.{title,body,enable,disable,radius,radiusValue:'{{km}} km',locate,save,saved,pushExplain,pushAllow,pushDenied,pushBlocked,openSettings,notSet,setHint,privacyNote:'Guardamos um ponto deslocado ~200 m, nunca a tua morada exata.'}`
  - `common.{share,copy,close,delete,confirm,now,call,openInMaps,useMyLocation,offlineQueued:'Sem rede: guardado no telemóvel, será enviado automaticamente.',outboxPending_one,outboxPending_other,retry}` (extend `common.common`)
  - `errors.{ALERT_NOT_FOUND,ALERT_NOT_ACTIVE,ALERT_ALREADY_ACTIVE,SIGHTING_NOT_FOUND,CANNOT_SIGHT_OWN_ALERT,LAST_SEEN_IN_FUTURE,FOUND_REPORT_NOT_FOUND,FOUND_REPORT_NOT_OPEN,FOUND_AT_IN_FUTURE,MATCH_NOT_FOUND,CONVERSATION_NOT_FOUND,CANNOT_CHAT_WITH_SELF,CONTEXT_NOT_FOUND,USER_BLOCKED}` (extend `common.errors`)
  - `moderation.targetType.{ALERT,SIGHTING,FOUND_REPORT}` if the moderation dictionary labels target types (check and extend consistently).

- [ ] **Step 10: `src/index.ts`** exports the six new api files and `./matching/index.js`. Run `pnpm --filter @patudos/shared test` (matching + i18n parity green), `pnpm --filter @patudos/shared build`, `pnpm --filter @patudos/shared lint typecheck`. Run `pnpm --filter mobile typecheck` and `pnpm --filter api typecheck` to confirm removing keys from `common.ts` broke nothing (the moved keys keep their paths).

- [ ] **Step 11: Commit** — `feat(shared): phase 3 contracts, rules-v1 matching and lost & found i18n`.

---

### Task 2: API schema, migration, dependencies and configuration

**Files:**

- Modify: `apps/api/prisma/schema.prisma`, `apps/api/src/config/env.ts`, `apps/api/.env.example`, `apps/api/test/e2e-env.ts`, `docker-compose.yml` (api env), `apps/api/package.json`, `apps/api/src/app.setup.ts`
- Create: `apps/api/prisma/migrations/20260926180000_phase3_lost_found/migration.sql`, `apps/api/src/common/geo.ts` (move), `apps/api/src/common/idempotency.ts`, `apps/api/src/common/client-ip.ts`, `apps/api/src/common/throttle.ts` (extend)
- Test: `apps/api/src/common/idempotency.spec.ts`, `apps/api/src/common/client-ip.spec.ts`, `apps/api/src/config/env.spec.ts` (extend)

**Interfaces:**

- Produces: Prisma models below; `IdempotencyKey()` param decorator returning `string | null` (validated UUID, 422 otherwise); `clientIp(req): string`, `hashIp(ip, secret): string`; throttle helpers `AlertsThrottle()` (per hour), `FoundThrottle()` (per hour), `SightingsThrottle()`, `MessagesThrottle()`, `PublicThrottle()` (per hour per IP), `DevicesThrottle()`.

- [ ] **Step 1: Install deps** (root: `pnpm --filter api add pdfkit qrcode expo-server-sdk @nestjs/schedule` and `pnpm --filter api add -D @types/pdfkit @types/qrcode`). Confirm `pnpm-lock.yaml` updated.

- [ ] **Step 2: Prisma schema** — add enums `AlertStatus {ACTIVE FOUND CANCELLED}`, `FoundReportStatus {OPEN REUNITED CLOSED}`, `Custody {WITH_ME SEEN_ON_STREET}`, `SightingKind {SEEN HAVE_IT}`, `ConversationContext {ALERT FOUND_REPORT QR_SCAN}`, `NotificationType {ALERT_NEARBY FOUND_NEARBY SIGHTING HAVE_IT MATCH MESSAGE}`, `DevicePlatform {android ios}`; extend `ReportTargetType` with `ALERT SIGHTING FOUND_REPORT`. Models (all ids `String @id @default(uuid()) @db.Uuid`, `createdAt DateTime @default(now())`; geography columns as `Unsupported("geography(Point,4326)")?` — nullable so Prisma `create` + raw `UPDATE` works, like Post):

```prisma
model LostAlert {
  id String @id @default(uuid()) @db.Uuid
  animalId String @db.Uuid
  animal Animal @relation(fields: [animalId], references: [id], onDelete: Cascade)
  ownerId String @db.Uuid
  owner User @relation("AlertOwner", fields: [ownerId], references: [id], onDelete: Cascade)
  publicSlug String @unique
  status AlertStatus @default(ACTIVE)
  lastSeenAt DateTime
  lastSeenLocation Unsupported("geography(Point,4326)")?
  description String?
  rewardCents Int?
  /// Frozen copy of the animal's matching attributes at creation.
  snapshot Json
  clientRequestId String? @db.Uuid
  resolvedAt DateTime?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  photos AlertPhoto[]
  sightings Sighting[]
  matches Match[]
  reunionPosts Post[]
  @@unique([ownerId, clientRequestId])
  @@index([status, createdAt(sort: Desc), id(sort: Desc)])
  @@index([ownerId, createdAt(sort: Desc)])
  @@index([animalId])
}
model AlertPhoto { alertId String @db.Uuid; alert LostAlert @relation(... Cascade); photoId String @db.Uuid; photo Photo @relation(... Cascade); position Int; @@id([alertId, photoId]) @@unique([alertId, position]) }
model Sighting {
  id, alertId (Cascade), reporterId String? @db.Uuid (relation "SightingReporter", onDelete: SetNull), kind SightingKind @default(SEEN),
  seenAt DateTime, location geography?, publicLocation geography?, note String?, photoId String? (SetNull), contactPhone String?, ipHash String?, clientRequestId String? @db.Uuid, createdAt
  @@unique([reporterId, clientRequestId]) @@index([alertId, createdAt(sort: Desc), id(sort: Desc)])
}
model FoundReport {
  id, reporterId (Cascade, relation "FoundReporter"), status FoundReportStatus @default(OPEN), species Species, size AnimalSize, colors Color[], sex Sex, custody Custody, note String?,
  location geography?, publicLocation geography?, foundAt DateTime, clientRequestId String? @db.Uuid, resolvedAt DateTime?, createdAt, updatedAt
  photos FoundReportPhoto[]; matches Match[]
  @@unique([reporterId, clientRequestId]) @@index([status, species]) @@index([status, createdAt(sort: Desc), id(sort: Desc)]) @@index([reporterId, createdAt(sort: Desc)])
}
model FoundReportPhoto { foundReportId, photoId, position; @@id([foundReportId, photoId]) @@unique([foundReportId, position]) }
model Match { id, alertId (Cascade), foundReportId (Cascade), strategy String, score Int, reasons Json, dismissedAt DateTime?, createdAt; @@unique([alertId, foundReportId, strategy]) @@index([foundReportId]) @@index([alertId, createdAt(sort: Desc), id(sort: Desc)]) }
model Conversation {
  id, ownerId String @db.Uuid (relation "ConversationOwner", Cascade), otherUserId String? @db.Uuid (relation "ConversationOther", SetNull),
  contextType ConversationContext, contextId String @db.Uuid, ownerSharesPhone Boolean @default(false), ownerSharesEmail Boolean @default(false),
  otherSharesPhone Boolean @default(false), otherSharesEmail Boolean @default(false), lastMessageAt DateTime?, createdAt, updatedAt
  messages Message[]
  @@unique([contextType, contextId, otherUserId]) @@index([ownerId, lastMessageAt(sort: Desc)]) @@index([otherUserId, lastMessageAt(sort: Desc)])
}
model Message { id, conversationId (Cascade), senderId String? @db.Uuid (SetNull), body String, createdAt, readAt DateTime?; @@index([conversationId, createdAt(sort: Desc), id(sort: Desc)]) }
model AlertZone { userId String @id @db.Uuid (Cascade), location geography?, radiusM Int @default(5000), enabled Boolean @default(true), updatedAt DateTime @updatedAt }
model Device { id, userId (Cascade), expoPushToken String @unique, platform DevicePlatform, lastSeenAt DateTime @default(now()), createdAt; @@index([userId]) }
model Notification { id, userId (Cascade), type NotificationType, payload Json, readAt DateTime?, pushedAt DateTime?, createdAt; @@index([userId, createdAt(sort: Desc), id(sort: Desc)]) @@index([userId, type, createdAt]) }
```

Also: `Post.alertId String? @db.Uuid` (relation to LostAlert, SetNull) and `Photo` relations `alertPhotos AlertPhoto[]`, `foundReportPhotos FoundReportPhoto[]`, `sightings Sighting[]`; `User` relations for the new tables; `Animal.alerts LostAlert[]`.
Write the migration by hand in the Prisma style (see phase 2 migration): CreateEnum, AlterType for `ReportTargetType` (`ALTER TYPE "ReportTargetType" ADD VALUE 'ALERT'; ...` — each ADD VALUE in its own statement), CreateTable, CreateIndex, AddForeignKey, then GiST indexes: `LostAlert_lastSeenLocation_idx`, `Sighting_publicLocation_idx`, `Sighting_location_idx`, `FoundReport_location_idx`, `FoundReport_publicLocation_idx`, `AlertZone_location_idx`. Run `pnpm --filter api prisma:generate` and `pnpm db:deploy` against the dev DB (and check `prisma migrate diff --from-migrations ... --to-schema-datamodel` reports no drift; if `db:migrate` is easier for you, use it with `--name phase3_lost_found` and then rename the folder to the timestamp above).

- [ ] **Step 3: env** — add to `env.ts` (+ `.env.example` with a comment each + `E2E_ENV`): `THROTTLE_ALERTS_LIMIT` (per hour, default 10), `THROTTLE_FOUND_LIMIT` (per hour, 10), `THROTTLE_SIGHTINGS_LIMIT` (per hour, 20), `THROTTLE_MESSAGES_LIMIT` (per minute, 30), `THROTTLE_PUBLIC_LIMIT` (per hour per IP, 5), `THROTTLE_DEVICES_LIMIT` (per minute, 10), `PROXIMITY_PUSH_DAILY_MAX` (5), `PUSH_ENABLED` ('true'|'false', default true; e2e `false`), `EXPO_ACCESS_TOKEN` (optional), `GEO_FUZZ_SECRET` (optional string min 16; falls back to `JWT_ACCESS_SECRET`), `TRUST_PROXY` ('true'|'false', default false; compose api: `true`), `IP_HASH_SECRET` (optional, falls back to `JWT_ACCESS_SECRET`). Extend `env.spec.ts` for defaults and the boolean transforms. docker-compose api env: `TRUST_PROXY: 'true'`, `PUSH_ENABLED: ${PUSH_ENABLED:-true}`.

- [ ] **Step 4: `app.setup.ts`** — when `TRUST_PROXY` is true: `app.getHttpAdapter().getInstance().set('trust proxy', 1)`. Document in PLAN §9 (Task 14) that clients can spoof X-Forwarded-For unless a real reverse proxy overwrites it.

- [ ] **Step 5: common helpers**
  - Move `src/posts/geo.ts` → `src/common/geo.ts`; `src/posts/geo.ts` becomes `export * from '../common/geo.js';`. Add `fuzzDeterministic(point, seed: string, opts = {minM: 150, maxM: 250, gridM: 100}): LatLng` — bearing and distance from the first 8 bytes of `sha256(seed)`, then snap lat/lng to a 100 m grid (lat step `gridM/111_320`, lng step `gridM/(111_320·cos lat)`). Spec: same input → same output; distance from the input within 100–350 m across 500 seeds; snapped coordinates are multiples of the step.
  - `src/common/idempotency.ts`: `export const IdempotencyKey = createParamDecorator(...)` reading `idempotency-key` header; empty → `null`; not a UUID → `AppError('VALIDATION_ERROR', 422, 'Idempotency-Key must be a UUID', [{field:'Idempotency-Key', constraints:['isUuid']}])`. Export `IDEMPOTENCY_HEADER = 'Idempotency-Key'` and an `@ApiIdempotencyKey()` swagger decorator (`ApiHeader`). Spec the pure validator `parseIdempotencyKey(header?: string)`.
  - `src/common/client-ip.ts`: `clientIp(req: Request): string` (`req.ip ?? req.socket.remoteAddress ?? '0.0.0.0'`), `hashIp(ip, secret)` = sha256 hex of `${secret}:${ip}` truncated to 32 chars. Spec both.
  - `src/common/throttle.ts`: add `perHour(envName, fallback)` and export `AlertsThrottle`, `FoundThrottle`, `SightingsThrottle`, `PublicThrottle` (hour) and `MessagesThrottle`, `DevicesThrottle` (minute).

- [ ] **Step 6: Run** `pnpm --filter api test`, `typecheck`, `lint`; run the full e2e suite (`pnpm test:e2e`) to confirm the migration applies on a clean DB and nothing regressed.

- [ ] **Step 7: Commit** — `feat(api): phase 3 foundation — lost & found schema, migration, env and shared helpers`.

---

### Task 3: API notifications module — devices, alert zone, inbox, push, proximity fan-out

**Files:**

- Create: `apps/api/src/notifications/notifications.module.ts` (`@Global()`), `notifications.service.ts`, `push.service.ts`, `push-receipts.cron.ts`, `alert-zone.service.ts`, `alert-zone.geo.repository.ts`, `devices.controller.ts`, `alert-zone.controller.ts`, `notifications.controller.ts`, `dto/notifications.dto.ts`, `notification-copy.ts`
- Modify: `apps/api/src/app.module.ts` (import `NotificationsModule`, `ScheduleModule.forRoot()`)
- Test: `src/notifications/notification-copy.spec.ts`, `src/notifications/push.service.spec.ts` (chunking + token validation with a stubbed Expo client), `test/notifications.e2e-spec.ts`

**Interfaces:**

- Consumes: `fuzzDeterministic`, `BlocksService.hiddenUserIds`, `PrismaService`, env.
- Produces:
  - `NotificationsService.notifyUser(userId: string, type: NotificationType, payload: Record<string, unknown>): Promise<void>` — inserts a `Notification` and pushes to all the user's devices (no daily cap).
  - `NotificationsService.notifyNearby(input: { type: 'ALERT_NEARBY' | 'FOUND_NEARBY'; point: LatLng; excludeUserId: string; payload: (distanceKm: number) => Record<string, unknown> }): Promise<{ notified: number }>` — zone query, excludes the author and anyone blocked either way with the author, skips users with ≥ `PROXIMITY_PUSH_DAILY_MAX` proximity notifications in the last 24 h, inserts rows, pushes, stamps `pushedAt`.
  - `afterResponse(label: string, fn: () => Promise<unknown>)` in `src/common/after-response.ts`: `setImmediate` + try/catch + `Logger.error`. Exposed for e2e: when `NODE_ENV === 'test'` the promise is also registered in `pendingBackgroundJobs` (exported `flushBackgroundJobs(): Promise<void>` used by tests instead of polling).
  - Routes: `POST /me/devices` (201, `DevicesThrottle`, upsert by token → moves the token to the current user), `DELETE /me/devices/:token` (204), `GET /me/alert-zone` → `{ zone }`, `PUT /me/alert-zone` (body `PutAlertZoneDto`; stores `fuzzDeterministic(location, `${userId}:${GEO_FUZZ_SECRET}`)`; returns the stored fuzzed point), `GET /me/notifications?cursor&limit` → page + `unreadCount`, `POST /me/notifications/read` `{ ids? }` → `{ unreadCount }`, `GET /me/notifications/unread-count`.
  - `PushService.send(messages: { to: string; title: string; body: string; data: Record<string, unknown> }[])` using `expo-server-sdk` (`Expo.isExpoPushToken`, `chunkPushNotifications`, `sendPushNotificationsAsync`), no-op when `PUSH_ENABLED=false`; stores ticket ids in memory; `PushReceiptsCron` (`@Cron(CronExpression.EVERY_30_MINUTES)`) fetches receipts and deletes devices whose receipt has `DeviceNotRegistered`.
  - `notification-copy.ts`: `pushCopy(type, payload, locale): { title, body }` using the shared `ptPT`/`en` dictionaries (`notifications.pushTitle.*` / `notifications.types.*`) with a tiny `{{var}}` interpolation.

- [ ] **Step 1: e2e first** (`test/notifications.e2e-spec.ts`): register device (201, re-register same token by another user moves it), delete device 204, alert-zone: GET → `{zone:null}`, PUT with radius 500 → 422, PUT valid → zone returned with location ≠ input and within 100–350 m (haversine in test), PUT same point 5 times → identical stored point (assert via `SELECT ST_Y/ST_X`), disabled zone; notifications page empty → `unreadCount 0`; insert 3 rows through `NotificationsService.notifyUser` (get it from `app.get`), page has 3 + unreadCount 3, mark two read → 1, mark all → 0, cursor walk `limit=2`; foreign user never sees them. Proximity: users A (Porto zone 5 km), B (Lisboa zone), C (Porto, blocked A), D (Porto, zone disabled), author E; call `notifyNearby` with Porto point → only A gets a row; call 6 more times → A has exactly `PROXIMITY_PUSH_DAILY_MAX` rows.
- [ ] **Step 2: Run e2e — fails (404 routes).**
- [ ] **Step 3: Implement** module, services, geo repository (`SELECT "userId" FROM "AlertZone" WHERE enabled AND location IS NOT NULL AND ST_DWithin(location, q.geog, "radiusM") AND "userId"::text <> ALL($excluded)`), controllers, DTOs (class-validator mirrors of the zod bodies), push service, cron, copy spec.
- [ ] **Step 4: Run** unit + e2e green; `pnpm --filter api lint typecheck`.
- [ ] **Step 5: Commit** — `feat(api): notifications — devices, alert zone, inbox and proximity push`.

---

### Task 4: API alerts module — lost alerts, sightings, poster PDF

**Files:**

- Create: `apps/api/src/alerts/alerts.module.ts`, `alerts.service.ts`, `alerts.geo.repository.ts`, `alert.mapper.ts`, `alert-ids.ts` (slug = `${slugify(animalName)}-${randomBase36(6)}` reusing `animals/animal-ids.ts` helpers), `alerts.controller.ts`, `my-alerts.controller.ts`, `sightings.service.ts`, `sightings.controller.ts`, `dto/alert.dto.ts`, `dto/sighting.dto.ts`
- Create: `apps/api/src/pdf/pdf.module.ts`, `poster.service.ts` (pdfkit + qrcode + sharp WebP→JPEG), `poster.spec.ts` (renders a buffer starting with `%PDF`, contains the slug URL text via `pdf-parse`-free check: assert `buffer.length > 5_000` and the QR was generated by spying on `qrcode.toBuffer`)
- Modify: `apps/api/src/posts/posts.service.ts` (add `createReunionPost(authorId, { alertId, animalId, photoIds, caption }): Promise<string>` — type `REUNION`, visibility PUBLIC, no fuzzing needed, bumps `postsCount`), `apps/api/src/app.module.ts`, `test/helpers.ts` (`createTestAlert(app, auth, animalId, overrides)`, `createTestSighting`), `apps/api/src/moderation/reports.service.ts` (targets ALERT → owner, SIGHTING → reporter (anonymous → cannot report, 422 `VALIDATION_ERROR`), loadTargets excerpts)
- Test: `test/alerts.e2e-spec.ts`, `src/alerts/alert.mapper.spec.ts` (snapshot builder), `src/pdf/poster.spec.ts`

**Interfaces:**

- Consumes: Task 1 schemas, Task 2 helpers, `NotificationsService`, `PostsService`, `UsersService.publicSelect/toPublicDto`, `toPhotoDto`, `BlocksService`.
- Produces:
  - `AlertsService`: `create(ownerId, dto, idemKey)`, `get(id, viewerId)`, `getBySlug(slug, viewerId)` (used by public), `listMine(ownerId, query)`, `listNearby(query, viewerId)` (ACTIVE only, `distanceKm`), `update(ownerId, id, dto)`, `markFound(ownerId, id, dto) → {alert, reunionPostId}`, `cancel(ownerId, id)`, `assertActiveVisible(id, viewerId)`, `toDto(row, viewerId, distanceKm?)`, `include` (animal+breed, photos, owner, `_count: {sightings, matches where dismissedAt null}`), `alertNotFound()`.
  - `AlertsGeoRepository`: `setLastSeen(tx, id, point)`, `readLastSeen(ids) → Map<id, LatLng>`, `nearby({point, radiusKm, hiddenUserIds, cursor, take})`, `snapshotRows(ids)` for matching (`{id, species,size,colors,sex,lastSeenAt, lat,lng}`), `candidatesForFound(found: {species, point, foundAt}) → rows` (ACTIVE, same species, `ST_DWithin 30 km`, `lastSeenAt BETWEEN foundAt − 60 d AND foundAt + 1 d`).
  - `SightingsService`: `create(alertId, reporterId | null, dto, opts: { kind, contactPhone?, ipHash?, idemKey? })`, `list(alertId, viewerId, query)` (exact `location` only for the alert owner, else `publicLocation` + `approximate: true`; `contactPhone` only for owner), `trail(alertId)` (chronological, owner only — used by mobile map trail via the same list endpoint ordered by `seenAt`; add `?order=seenAt` handled by `list`).
  - `PosterService.render(alert: AlertRow, photoBuffer: Buffer | null, shareUrl: string, locale): Promise<Buffer>`.
  - Routes (all under `/v1`): `POST /alerts` (201, `AlertsThrottle`, `Idempotency-Key`; 422 `ALERT_ALREADY_ACTIVE` if the animal already has an ACTIVE alert; 404 `ANIMAL_NOT_FOUND` for foreign animal; 422 `LAST_SEEN_IN_FUTURE` (> now + 5 min) or older than `ALERT_MAX_LAST_SEEN_AGE_DAYS`; copies the animal's photo links into `AlertPhoto`; `snapshot = {species,size,colors,sex,name}`; after response: `notifyNearby(ALERT_NEARBY)` and `MatchingService.runForAlert(id)` (Task 5 — call through an injected optional provider; in this task leave a `MatchingHook` interface with a no-op default provider `MATCHING_HOOK` token that Task 5 replaces), `GET /alerts/nearby?lat&lng&radiusKm&cursor&limit` (`@Public`, `OptionalUser`), `GET /alerts/:id` (`@Public`; non-ACTIVE alerts visible only to the owner → others 404), `PATCH /alerts/:id` (owner, ACTIVE only), `POST /alerts/:id/found` (owner; → FOUND, `resolvedAt`, optional REUNION post; also sets all this alert's non-dismissed matches' found reports? no — leave found reports alone), `POST /alerts/:id/cancel` (owner; ACTIVE → CANCELLED), `GET /me/alerts?status=` (all statuses, cursor), `GET /alerts/:id/sightings?cursor&limit&order=createdAt|seenAt`, `POST /alerts/:id/sightings` (201, `SightingsThrottle`, `Idempotency-Key`; not the owner (422 `CANNOT_SIGHT_OWN_ALERT`), not blocked either way (404 alert), alert ACTIVE (422 `ALERT_NOT_ACTIVE`), photo must be READY and owned by reporter; stores exact `location` and `publicLocation = fuzzLatLng(location)`; after response `notifyUser(owner, 'SIGHTING', ...)`), `GET /alerts/:id/poster.pdf` (owner or public? → owner-only here; the public copy lives under `/public` in Task 7; `Content-Type: application/pdf`, `Content-Disposition: inline; filename="patudos-<slug>.pdf"`, sends via `res.end(buffer)` with `@Res({ passthrough: false })`).
  - `shareUrl = ${WEB_BASE_URL}/a/${publicSlug}`.

- [ ] **Step 1: Write `test/alerts.e2e-spec.ts`** covering: create (201, schema parse, photos copied in order, snapshot, `isMine`, `shareUrl`), idempotent replay (same key → 200/201 same id, different body ignored, exactly one row), second ACTIVE alert for same animal → 422, foreign animal → 404, validation 422 field list, future lastSeenAt → 422; GET as owner/other/anon (other sees `matchesCount: 0`, no owner-only leak), CANCELLED alert → 404 for others / 200 for owner; nearby: Porto vs Lisboa alerts, radius, `distanceKm` rounding, blocked owner hidden, cursor walk; PATCH by non-owner → 404; found → status FOUND + `resolvedAt`, with `createPost:true` → REUNION post visible via `GET /posts/:id` with `type:'REUNION'` and the alert's photos; cancel; my alerts filter by status; sightings: owner cannot sight own alert (422), other creates with photo (201), anonymous e2e not here (Task 7), list as owner → exact location (`approximate:false`) equals what was sent; list as reporter/other → `approximate:true` and distance 95–305 m from the exact point; idempotent replay; blocked user → 404; non-active → 422; `order=seenAt` ascending; poster.pdf → 200 `application/pdf`, body starts with `%PDF-`, non-owner 404; report an ALERT (`POST /reports {targetType:'ALERT'}`) → 201, admin sees excerpt.
- [ ] **Step 2: Run — fails.**
- [ ] **Step 3: Implement.** Keep controllers thin; mapper builds DTOs; geo repository owns all SQL. Poster layout (A4 portrait, margins 36): red band "DESAPARECIDO" (`poster.missing`), animal name 40 pt, photo (max 380×380, centred; skip gracefully if none), lines: species/breed/size/colours (translated via `ptPT.animals.*`), `poster.lastSeen` + date `dd/MM/yyyy HH:mm` (Europe/Lisbon via `Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', ... })`), description (max 6 lines), reward line when set (`(rewardCents/100).toFixed(2) €`), QR (220 px, `qrcode.toBuffer(shareUrl, { width: 440, margin: 1 })`) + `poster.scan` + the URL in monospace, footer `poster.footer`.
- [ ] **Step 4: Run** unit + e2e + lint + typecheck green.
- [ ] **Step 5: Commit** — `feat(api): lost alerts, sightings and poster PDF`.

---

### Task 5: API found reports and matching

**Files:**

- Create: `apps/api/src/found/found.module.ts`, `found.service.ts`, `found.geo.repository.ts`, `found.mapper.ts`, `found.controller.ts`, `my-found.controller.ts`, `dto/found.dto.ts`; `apps/api/src/matching/matching.module.ts`, `match-strategy.ts`, `rules-v1.strategy.ts`, `matching.service.ts`, `matches.controller.ts`, `match.mapper.ts`, `dto/match.dto.ts`
- Modify: `apps/api/src/alerts/*` (replace the no-op `MATCHING_HOOK` with `MatchingService`), `app.module.ts`, `test/helpers.ts` (`createTestFoundReport`), `moderation/reports.service.ts` (FOUND_REPORT target → reporter)
- Test: `src/matching/rules-v1.strategy.spec.ts` (adapter maps rows → shared inputs and filters nulls), `test/found-matching.e2e-spec.ts`

**Interfaces:**

- Consumes: `scoreMatch`, `MATCH_STRATEGY_RULES_V1`, `AlertsGeoRepository.candidatesForFound`, `AlertsService`, `NotificationsService`, `fuzzLatLng`.
- Produces:
  - `match-strategy.ts`:
    ```ts
    export interface LostCandidate extends MatchLostInput {
      alertId: string;
      ownerId: string;
      animalName: string;
    }
    export interface FoundCandidate extends MatchFoundInput {
      foundReportId: string;
      reporterId: string;
    }
    export interface MatchStrategy {
      readonly id: string;
      candidatesForAlert(alert: LostCandidate): Promise<FoundCandidate[]>;
      candidatesForFound(found: FoundCandidate): Promise<LostCandidate[]>;
      score(lost: MatchLostInput, found: MatchFoundInput): MatchResult | null;
    }
    export const MATCH_STRATEGIES = Symbol('MATCH_STRATEGIES'); // multi-provider array
    ```
  - `MatchingService.runForAlert(alertId): Promise<Match[]>` and `runForFound(foundReportId): Promise<Match[]>`: for every registered strategy, load candidates, score, `upsert` `Match` on `(alertId, foundReportId, strategy)` (keep `dismissedAt`), then `notifyUser` alert owner (`MATCH`) and found reporter (`MATCH`) for _new_ matches only. `runForFound` is awaited inside the `POST /found-reports` handler (synchronous result per PLAN §4); `runForAlert` runs after response.
  - `FoundGeoRepository`: `setLocations(tx, id, exact, fuzzed)`, `readLocations(ids) → Map<id,{exact,public}>`, `nearby(...)` on `publicLocation`, `candidatesForAlert(alert: {species, point, lastSeenAt})` (OPEN, same species, 30 km, `foundAt BETWEEN lastSeenAt − 1 d AND lastSeenAt + 60 d`).
  - `FoundService`: `create(reporterId, dto, idemKey) → { report, matches }`, `get(id, viewerId)` (exact location when viewer is reporter or owns an alert with a non-dismissed Match to this report — one `match.findFirst` query), `listMine`, `listNearby`, `update(reporterId, id, dto)` (status → REUNITED/CLOSED sets `resolvedAt`), `matchesFor(id, viewerId, query)`, `toDto(row, viewerId, opts)`.
  - Routes: `POST /found-reports` (201, `FoundThrottle`, `Idempotency-Key`, validates photos READY+owned, `FOUND_AT_IN_FUTURE`; stores `location` exact + `publicLocation = fuzzLatLng(location)`; response `{ report, matches }`; after response `notifyNearby(FOUND_NEARBY)`), `GET /found-reports/nearby` (`@Public`), `GET /found-reports/:id` (`@Public`: OPEN for everyone; other statuses only for reporter), `PATCH /found-reports/:id` (reporter), `GET /me/found-reports`, `GET /found-reports/:id/matches` (reporter only; embeds `alert`), `GET /alerts/:id/matches` (owner only; embeds `foundReport` with exact location since a match exists), `POST /matches/:id/dismiss` (alert owner or found reporter; sets `dismissedAt`; 204), `POST /matches/:id/restore` (204).

- [ ] **Step 1: Write `test/found-matching.e2e-spec.ts`**: create found report (201, `report.approximate:false` for reporter, photos, matches `[]` when no alert); create an ACTIVE alert (DOG, MEDIUM, BLACK+WHITE, MALE, Porto, lastSeen now − 2 h) then a found report DOG MEDIUM BLACK+WHITE MALE 1 km away now → response `matches[0].score ≥ 90` with reasons containing `SAME_SPECIES`, `DISTANCE`; `Match` row unique; owner sees `GET /alerts/:id/matches` with `foundReport.approximate:false` (exact location equal to what reporter sent); other user `GET /found-reports/:id` → `approximate:true` and 95–305 m away; reporter sees `GET /found-reports/:id/matches` with `alert` embedded; a CAT found report → no match; a found report in Lisboa → no match; a found report 70 days later → no match; alert created _after_ a found report → `runForAlert` via `flushBackgroundJobs()` creates the match and a `MATCH` notification for both users; dismiss → `matchesCount` decrements and match hidden by default (`?includeDismissed=true` shows it), restore; foreign dismiss → 404; idempotent replay; PATCH status REUNITED by reporter, by other → 404; validation 422; nearby list + cursor; report FOUND_REPORT target.
- [ ] **Step 2: Run — fails.** **Step 3: Implement.** **Step 4: All green.**
- [ ] **Step 5: Commit** — `feat(api): found reports and rules-v1 matching`.

---

### Task 6: API chat module

**Files:**

- Create: `apps/api/src/chat/chat.module.ts`, `conversations.service.ts`, `messages.service.ts`, `chat.controller.ts`, `conversation.mapper.ts`, `dto/chat.dto.ts`
- Modify: `app.module.ts`, `users/users.service.ts` (`exportData` adds alerts, foundReports, sightings, conversations+messages, notifications, alertZone, devices — Task 6 owns this because chat is the last personal-data table), `test/helpers.ts`
- Test: `test/chat.e2e-spec.ts`, `src/chat/conversation.mapper.spec.ts` (contact visibility matrix)

**Interfaces:**

- Consumes: `AlertsService.get`/`FoundService.get` for context lookup + title/thumb, `BlocksService.isBlockedEitherWay`, `NotificationsService.notifyUser`, `UsersService`.
- Produces routes: `POST /conversations` `{contextType, contextId}` (201; caller must not be the context owner → 422 `CANNOT_CHAT_WITH_SELF`; context must exist and be visible → 404 `CONTEXT_NOT_FOUND`; blocked either way → 404 `CONTEXT_NOT_FOUND`; idempotent: returns the existing conversation for `(contextType, contextId, otherUserId)`), `GET /conversations?cursor&limit` (mine as owner or other; ordered by `lastMessageAt DESC NULLS LAST, id DESC` — hand-written keyset, cursor encodes `lastMessageAt ?? createdAt`), `GET /conversations/:id` , `GET /conversations/:id/messages?cursor&limit` (newest first; marks the counterpart's unread messages as read), `POST /conversations/:id/messages` (201, `MessagesThrottle`; 404 when the counterpart account is gone (`otherUserId null` or owner deleted); after response `notifyUser(recipient, 'MESSAGE', {conversationId, fromName, preview: body.slice(0,80)})`), `PATCH /conversations/:id/sharing` `{phone?, email?}` (sets the caller's side flags; returns conversation).
- Contact visibility: `otherContacts.phone` = counterpart's `User.phone` only when their side's `SharesPhone` is true (same for email). Blocking after creation: both `GET` and `POST` answer 404.

- [ ] **Step 1: Write `test/chat.e2e-spec.ts`** (start conversation on an alert, on a found report; self → 422; blocked → 404; duplicate start returns same id; send/receive; unread counts; read marking on fetch; sharing toggles reveal/hide phone and email; deleted counterpart (delete account via `DELETE /me`) → list works with `other:null`, send → 404; cursor walk of messages; throttle var present; `GET /me/export` includes `alerts`, `foundReports`, `conversations`).
- [ ] **Step 2–4: fail → implement → green.**
- [ ] **Step 5: Commit** — `feat(api): chat conversations with opt-in contact sharing`.

---

### Task 7: API map, public endpoints and privacy sweep

**Files:**

- Create: `apps/api/src/map/map.module.ts`, `map.geo.repository.ts`, `map.service.ts`, `map.controller.ts`, `dto/map.dto.ts`; `apps/api/src/public/public.module.ts`, `public-alerts.controller.ts`, `public.service.ts`, `dto/public.dto.ts`
- Modify: `app.module.ts`, `test/helpers.ts`
- Test: `test/map-public.e2e-spec.ts`, `test/privacy.e2e-spec.ts`, `src/map/map.service.spec.ts` (bbox/types parsing)

**Interfaces:**

- `GET /map?bbox&species&types&since` (`@Public`, `OptionalUser` for `hiddenUserIds`): union query in `map.geo.repository.ts` over ACTIVE alerts (`lastSeenLocation`, `at = lastSeenAt`, title = animal name, thumb = first alert photo), OPEN found reports (`publicLocation`, `at = foundAt`, title = species key e.g. `'DOG'` — client translates, thumb first photo), sightings of ACTIVE alerts (`publicLocation`, `at = seenAt`, title = animal name, `alertId`); `since` default now − 30 days; `ST_Intersects(col, ST_MakeEnvelope(minLng,minLat,maxLng,maxLat,4326)::geography)`; bbox larger than 2°×2° → 422 `VALIDATION_ERROR` (field `bbox`); ordered by `at DESC`, `LIMIT 501` → `truncated`.
- Public (all `@Public()`, `PublicThrottle()` on the POSTs, `TRUST_PROXY` for IP): `GET /public/alerts/:slug` → `alertSchema` (viewerId null; 404 unless ACTIVE or FOUND — FOUND pages show the happy ending; CANCELLED → 404) plus `sightings: sightingSchema[]` (last 20, approximate) as `publicAlertSchema = alertSchema.extend({ sightings })` (add to shared `alerts.ts` in this task), `POST /public/alerts/:slug/sightings` body `{ seenAt, location, note?, website?: string }` — `website` is the honeypot: non-empty → 204 and nothing stored; otherwise creates an anonymous SEEN sighting (`reporterId null`, `ipHash`), 201 returns `{ id }`; `POST /public/alerts/:slug/have-it` `{ note (min 3), contactPhone? (phoneSchema), location?, website? }` → HAVE_IT sighting (when `location` is absent, store the alert's `lastSeenLocation` as both `location` and `publicLocation`) + `notifyUser(owner,'HAVE_IT')`; `GET /public/alerts/:slug/poster.pdf` (ACTIVE only).
- Privacy e2e (`test/privacy.e2e-spec.ts`): build a world (owner with phone + microchipped animal, alert, sightings with contactPhone, found report, match, conversation) then fetch every public/other-user endpoint (`/public/alerts/:slug`, `/alerts/:id` as other, `/alerts/nearby`, `/alerts/:id/sightings` as other, `/found-reports/:id` as other, `/found-reports/nearby`, `/map`, `/posts/:id` for the reunion post, `/animals/:id` as other) and assert `JSON.stringify(body)` contains none of: the microchip, the owner's email, phone, `contactPhone`, `"ipHash"`, `"clientRequestId"`, and that every non-owner `location` for found/sightings is ≥ 95 m from the exact one.

- [ ] **Step 1: tests** (map: items of the three types inside bbox, species filter, types filter, since, blocked owner excluded, oversized bbox 422, truncated flag with 501 seeded sightings via direct inserts; public: GET by slug, 404 for cancelled, anonymous sighting 201 + shows to owner as `reporter:null`, honeypot 204 + no row, rate limit: boot a second app with `process.env.THROTTLE_PUBLIC_LIMIT='2'` before dynamic import → third POST 429 `RATE_LIMITED`; have-it → owner notification `HAVE_IT` + sighting `kind HAVE_IT` with `contactPhone` visible to owner only; poster public 200).
- [ ] **Step 2–4: fail → implement → green.** Full `pnpm test:e2e` green.
- [ ] **Step 5: Commit** — `feat(api): map endpoint, public alert endpoints and privacy e2e`.

---

### Task 8: Seed data for phase 3

**Files:**

- Create: `apps/api/prisma/data/seed-lost-found.ts`; Modify: `apps/api/prisma/seed.ts`

- [ ] **Step 1:** Add `SEED_ZONES` (every seed user: their city coordinates, 5 km, enabled), `SEED_ALERTS` (Ana's "Bolinhas" ACTIVE in Porto, lastSeen 6 h ago, description, reward 50 €; Joana's "Nina" FOUND 3 days ago with a REUNION post; Carla's "Faísca" ACTIVE in Amarante), `SEED_SIGHTINGS` (3 on Bolinhas by Rui + one anonymous, spread over 6 h and ~1 km trail), `SEED_FOUND` (Miguel found a DOG MEDIUM BLACK/WHITE MALE in Porto 1 h ago → should match Bolinhas; Pedro found a CAT in Amarante), `SEED_CONVERSATIONS` (Rui ↔ Ana about Bolinhas, 3 messages), run matching through `MatchingService` for the seeded alerts, and 2 notifications for Ana. Idempotent by natural keys (owner+animal+status for alerts; reporter+foundAt for found).
- [ ] **Step 2:** `pnpm seed` twice on the dev DB → no duplicates; `GET /v1/map?bbox=-8.75,41.05,-8.5,41.25` returns the Porto items.
- [ ] **Step 3: Commit** — `feat(api): seed lost & found data`.

---

### Task 9: Mobile foundation — deps, API layer, outbox, push registration

**Files:**

- Modify: `apps/mobile/package.json` (deps + jest `transformIgnorePatterns` add `supercluster|kdbush|react-native-maps|@react-native-async-storage|@react-native-community`), `apps/mobile/app.config.ts` (plugins: `expo-notifications` with icon/colour, `react-native-maps` needs no plugin; keep `android.config.googleMaps`), `apps/mobile/app/_layout.tsx` (mount `OutboxBootstrap` + `PushBootstrap` components inside the providers), `apps/mobile/src/features/profile/use-profile-mutations.ts` (`useEndSession` also `useOutbox.getState().clear()` and unregisters the device token best-effort)
- Create: `src/api/alerts.ts`, `src/api/found.ts`, `src/api/matches.ts`, `src/api/chat.ts`, `src/api/notifications.ts`, `src/api/map.ts`; `src/offline/outbox-store.ts`, `src/offline/outbox-runner.ts`, `src/offline/outbox-photos.ts`, `src/offline/OutboxBootstrap.tsx`, `src/offline/use-outbox.ts`; `src/notifications/push.ts`, `src/notifications/PushBootstrap.tsx`, `src/notifications/handle-notification.ts`; `src/lib/uuid.ts` (`expo-crypto` `randomUUID`)
- Test: `src/api/alerts.test.ts` (URL building), `src/offline/outbox-store.test.ts`, `src/offline/outbox-runner.test.ts`, `src/notifications/handle-notification.test.ts`

**Interfaces:**

- Install with `pnpm --filter mobile exec expo install react-native-maps expo-notifications expo-device expo-crypto @react-native-community/netinfo @react-native-async-storage/async-storage @react-native-community/datetimepicker` and `pnpm --filter mobile add supercluster` + `-D @types/supercluster`.
- API objects (all paths `/v1/...`, schemas from shared): `alertsApi { create(body, idemKey) → authedFetch('/v1/alerts', {method:'POST', body, headers:{'Idempotency-Key': idemKey}, schema: alertSchema}), get(id) (fetchMaybeAuthed), nearby({lat,lng,radiusKm,cursor}), mine({status?,cursor}), update, markFound(id, body), cancel(id), sightings(id, {cursor, order}), addSighting(id, body, idemKey), matches(id, cursor), posterUrl(id) }`, `foundApi { create(body, idemKey) → createFoundReportResponseSchema, get, nearby, mine, update, matches }`, `matchesApi { dismiss(id), restore(id) }`, `chatApi { start(body), list(cursor), get(id), messages(id, cursor), send(id, body), setSharing(id, body) }`, `notificationsApi { list(cursor), markRead(ids?), unreadCount(), registerDevice(body), unregisterDevice(token), getZone(), putZone(body) }`, `mapApi { items({bbox, species?, types?, since?}) }`.
- Outbox (`outbox-store.ts`, zustand + `persist` with AsyncStorage `createJSONStorage`):
  ```ts
  export type OutboxKind = 'alert' | 'found' | 'sighting';
  export interface OutboxItem { id: string /* = Idempotency-Key */; kind: OutboxKind; userId: string; createdAt: string;
    body: CreateAlertBody | CreateFoundReportBody | (CreateSightingBody & { alertId: string });
    /** Local copies under documentDirectory/outbox/<id>/; uploaded at flush time. */ photoUris: string[];
    status: 'pending' | 'sending' | 'failed'; attempts: number; lastError: string | null }
  interface OutboxState { items: OutboxItem[]; enqueue(item: Omit<OutboxItem,'status'|'attempts'|'lastError'|'createdAt'>): void; markSending(id); markFailed(id, error); remove(id); clear(); }
  export const useOutbox = create<OutboxState>()(persist(..., { name: 'patudos.outbox', storage: createJSONStorage(() => AsyncStorage) }));
  ```
  `outbox-runner.ts`: `flushOutbox(deps = { uploadPhoto, alertsApi, foundApi, queryClient })` — sequential, oldest first, only items of the signed-in user; for each: upload photos (`uploadPhoto(uri)`) → call API with `item.id` as `Idempotency-Key` → on success `remove`, delete local copies, invalidate the relevant queries (`alertKeys.mine()`, `foundKeys.mine()`, `alertKeys.sightings(alertId)`); on `ApiClientError.statusCode === 0` stop the loop (still offline); on 4xx `markFailed` (user sees it and can delete). Exposed `isOfflineError(err)`.
  `outbox-photos.ts`: `stashPhotos(id, uris) → string[]` (copy with `expo-file-system` `File.copy` into `Paths.document/outbox/<id>/`), `dropPhotos(id)`.
  `OutboxBootstrap.tsx`: subscribes `NetInfo.addEventListener` → when `isConnected && isInternetReachable !== false` call `flushOutbox`; also on app start and on `AppState` active. `use-outbox.ts`: `usePendingOutboxCount(userId)`.
  Creation hooks (`useCreateAlert`, `useCreateFoundReport`, `useAddSighting`, defined in Task 10/11 feature files) use `submitOrQueue({ kind, body, photoUris, run })`: generate `id = randomUUID()`; try `run(id)`; on `isOfflineError` → `stashPhotos` + `enqueue` and resolve `{ queued: true }`.
- Push (`push.ts`): `registerForPush(): Promise<string | null>` — only on a physical device or when `Device.isDevice || __DEV__`; `Notifications.getPermissionsAsync` → if undetermined return `null` (the zone screen asks explicitly with an explanation); if granted `getExpoPushTokenAsync({ projectId })` (projectId from `Constants.expoConfig.extra.eas.projectId`; return null when missing and log once) → `notificationsApi.registerDevice`. `requestPushPermission()` for the zone screen. `PushBootstrap.tsx`: when `status==='signedIn'` call `registerForPush()` best-effort; set `Notifications.setNotificationHandler` (show alert + sound); on `addNotificationResponseReceivedListener` → `routeForNotification(data)` → `router.push`. `handle-notification.ts` (pure): `routeForNotification(data: Record<string, unknown>): Href | null` mapping `type` → `/alerts/[id]`, `/found/[id]`, `/alerts/[id]/matches`, `/chat/[id]`.

- [ ] **Step 1:** Install deps; `pnpm --filter mobile typecheck` still green; add jest mocks for the native modules in a new `jest.setup.js` section (`jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'))`, `jest.mock('@react-native-community/netinfo', ...)`, `jest.mock('expo-notifications', ...)`, `jest.mock('react-native-maps', ...)` returning simple `View`s).
- [ ] **Step 2:** Tests first for the outbox store (enqueue/persist shape, per-user filtering, markFailed), runner (offline error stops and keeps item; success removes + invalidates; 422 marks failed; uses the item id as `Idempotency-Key`), `routeForNotification`, alerts URL building.
- [ ] **Step 3:** Implement; `pnpm --filter mobile test lint typecheck` green.
- [ ] **Step 4: Commit** — `feat(mobile): phase 3 foundation — maps/push deps, lost & found API layer, offline outbox`.

---

### Task 10: Mobile — lost alert flow and alert detail

**Files:**

- Rewrite: `app/(tabs)/lost-found.tsx`
- Create: `app/alerts/new.tsx`, `app/alerts/[id]/index.tsx`, `app/alerts/[id]/sighting.tsx`, `app/alerts/[id]/matches.tsx`, `src/features/alerts/{keys.ts,queries.ts,AlertCard.tsx,AlertForm.tsx,AlertStatusBadge.tsx,SightingRow.tsx,SightingForm.tsx,TrailMap.tsx,LocationPicker.tsx,DateTimeField.tsx,use-alert-actions.ts,share.ts,form-mapping.ts,form-mapping.test.ts,queries.test.tsx}`, `src/features/matches/{MatchCard.tsx,queries.ts}`
- Modify: `app/animals/[id]/index.tsx` (owner sees a "Desapareceu?" button → `/alerts/new?animalId=`; an ACTIVE alert banner links to it), `src/features/profile/*` no.

**Screens (all copy through `t()`):**

- **Lost & Found tab**: two big CTAs (`lostFound.lostCta` → `/alerts/new`, `lostFound.foundCta` → `/found/new`; signed-out users see `lostFound.signInToCreate` and go to login); pending outbox banner (`common.outboxPending`); section "Os meus alertas" (`useMyAlerts({status:'ACTIVE'})`, `AlertCard`); section "Perto de ti" (`useApproxLocation` + `LocationCard` pattern from the feed, radius chips 5/10/25 km, `useNearbyAlerts` infinite list) with empty/loading/error states.
- **`/alerts/new?animalId=`** ("≤ 30 s" flow): animal chips from `useMyAnimals` (preselected from param; if the user has no animals → `StateView` with "Adicionar animal"); `LocationPicker` (MapView with a draggable marker; initial region = current approximate location via `useApproxLocation` or Porto fallback; `pinHint` + `homeWarning` notice always visible); `DateTimeField`: preset chips (`now`, `oneHourAgo`, `thisMorning`, `yesterday`) + `customTime` opening `@react-native-community/datetimepicker` (date then time); description `TextArea` (optional, prefilled with the animal's `distinctiveMarks`); reward `TextField` (numeric, euros → cents); submit → `useCreateAlert` (`submitOrQueue`) → on success `router.replace('/alerts/[id]')`; queued → `Notice` `alerts.form.queued` and back to the tab. Errors via `describeSaveError`-style mapping (`alerts.form.errors.*`).
- **`/alerts/[id]`**: header title = animal name; `PhotoCarousel`; `AlertStatusBadge`; last seen (relative time + `openInMaps` link `geo:lat,lng?q=`), reward, description; **TrailMap** (MapView: last-seen marker + numbered sighting markers in `seenAt` order + `Polyline` through them — owner sees exact points, others approximate with a note `alerts.detail.approximateLocation`); owner actions (`useAlertActions`): "Marcar como encontrado" → `ActionSheet` confirm with a `Switch` "Publicar reencontro" (`createPost`) → on success show `Notice` and, if a post was created, `router.push('/posts/[id]')`; "Cancelar alerta" confirm; "Partilhar" (`Share.share({ message: t('alerts.detail.shareText', {...}) })`, `share.ts` builds the text); "Cartaz PDF" (download via `expo-file-system` `File.downloadFileAsync(alertsApi.posterUrl(id), Paths.cache, { headers: authorization })` then `expo-sharing` `shareAsync`); "Correspondências ({{count}})" → `/alerts/[id]/matches`. Non-owner actions: "Vi este animal" → `/alerts/[id]/sighting`; "Contactar dono" → `chatApi.start({contextType:'ALERT', contextId})` then `/chat/[id]`; report via `ReportSheet` (targetType ALERT). Sightings list (`SightingRow`: relative time, note, photo thumb, anonymous label, approximate label, `call` button for HAVE_IT with `contactPhone` → `Linking.openURL('tel:')`).
- **`/alerts/[id]/sighting`**: `LocationPicker`, `DateTimeField`, note, one optional photo (`usePhotoUploads([], 1)`), submit via `useAddSighting` (`submitOrQueue`, kind `sighting`).
- **`/alerts/[id]/matches`**: infinite list of `MatchCard` (score pill, reasons chips translated via `matches.reasons.*`, found report photo + `foundAt` + `custody`), tap → `/found/[id]`, swipe/long-press → dismiss.
- Query keys: `alertKeys = { all:['alerts'], mine:(status)=>['alerts','mine',status], nearby:(coords,km)=>['alerts','nearby',lat,lng,km], detail:(id)=>['alerts',id], sightings:(id,order)=>['alerts',id,'sightings',order], matches:(id)=>['alerts',id,'matches'] }`. Mutations invalidate `mine`, `detail`; `markFound` also invalidates `['feed']` and `animalKeys.detail(animalId)`.

- [ ] **Step 1:** Unit tests: `form-mapping.test.ts` (presets → ISO, euros → cents rounding, validation messages), `queries.test.tsx` (create → detail cache seeded + `mine` invalidated; queued path enqueues with the same id; `useMarkFound` invalidates feed), `share.test.ts`.
- [ ] **Step 2:** Implement screens/components; `pnpm --filter mobile test lint typecheck` green.
- [ ] **Step 3: Commit** — `feat(mobile): lost alert flow, alert detail with sightings trail, matches`.

---

### Task 11: Mobile — found report flow, matches and chat

**Files:**

- Create: `app/found/new.tsx`, `app/found/[id]/index.tsx`, `app/found/[id]/matches.tsx`, `app/chat/index.tsx`, `app/chat/[id].tsx`, `src/features/found/{keys.ts,queries.ts,FoundForm.tsx,FoundCard.tsx,form-mapping.ts,form-mapping.test.ts,ImmediateMatches.tsx}`, `src/features/chat/{keys.ts,queries.ts,ConversationRow.tsx,MessageBubble.tsx,ScamNotice.tsx,SharingSheet.tsx,queries.test.tsx,group-messages.ts,group-messages.test.ts}`
- Modify: `app/(tabs)/lost-found.tsx` (section "Os meus encontrados" + nearby found reports segment), `app/(tabs)/profile.tsx` (`ActionRow` → `/chat`, `/profile/alert-zone`, `/notifications`)

**Screens:**

- **`/found/new`**: species chips, size chips, colours (max 4), sex chips, custody segmented (`WITH_ME` / `SEEN_ON_STREET`), photos (`usePhotoUploads([], FOUND_MAX_PHOTOS)`), `LocationPicker` (reuse from Task 10; default current location), `DateTimeField` (default now), note; submit via `useCreateFoundReport` (`submitOrQueue`, kind `found`); on success navigate to `/found/[id]` with `ImmediateMatches` shown on top (`matches.immediateTitle` with count, cards → `/alerts/[id]`; when none → `matches.immediateNone`). Queued → notice + back.
- **`/found/[id]`**: photos, status badge, attributes, custody, found time, map (single marker; `approximateLocation` note for non-reporters), reporter actions: "Correspondências" → `/found/[id]/matches`, "Marcar como reunido", "Fechar"; non-reporter: "Contactar quem encontrou" → `chatApi.start({contextType:'FOUND_REPORT'})`; report (targetType FOUND_REPORT).
- **`/chat`**: infinite conversation list (`ConversationRow`: counterpart avatar/name or `chat.deletedUser`, context title + thumb, last message preview, unread badge, relative time). `refetchInterval: 8_000` while focused (`useIsFocused` from `@react-navigation/native`).
- **`/chat/[id]`**: `ScamNotice` pinned at top (`chat.scamWarning`, `accessibilityRole="alert"`); inverted `FlatList` of `MessageBubble`s (grouped by day via `group-messages.ts`: `groupByDay(messages, now) → sections with `today`/`yesterday`/date labels`); `useMessages(id)` infinite query with `refetchInterval: 4_000` while focused; composer (`TextArea` + send `IconButton`, optimistic append then invalidate); header: counterpart name, `IconButton` "info" → `SharingSheet` (`ActionSheet` with two `Switch`es for my phone/email sharing → `useSetSharing`; shows counterpart contacts when shared with `tel:`/`mailto:` links; `chat.noContacts` otherwise) and block/report actions (targetType USER).
- Keys: `foundKeys`, `chatKeys = { all:['chat'], list:()=>['chat','list'], detail:(id)=>['chat',id], messages:(id)=>['chat',id,'messages'] }`; `useUnreadMessages` not needed (unreadCount comes per conversation).

- [ ] **Step 1:** Tests: `found/form-mapping.test.ts`, `chat/group-messages.test.ts`, `chat/queries.test.tsx` (send appends optimistically, list polls only when focused — assert `refetchInterval` option via a wrapper mock or skip polling assertion and test invalidation), `found/queries.test.tsx` (create returns `{report, matches}` and seeds detail cache).
- [ ] **Step 2:** Implement; `pnpm --filter mobile test lint typecheck` green.
- [ ] **Step 3: Commit** — `feat(mobile): found report flow with immediate matches and chat`.

---

### Task 12: Mobile — map tab with clustering, alert zone, notifications inbox

**Files:**

- Rewrite: `app/(tabs)/map.tsx`; Create: `app/profile/alert-zone.tsx`, `app/notifications.tsx`, `src/features/map/{queries.ts,clusters.ts,clusters.test.ts,MapFilters.tsx,MapMarker.tsx,ClusterMarker.tsx,map-store.ts,bbox.ts,bbox.test.ts}`, `src/features/zone/{queries.ts,ZoneMap.tsx,RadiusChips.tsx,queries.test.tsx}`, `src/features/notifications/{keys.ts,queries.ts,NotificationRow.tsx,notification-text.ts,notification-text.test.ts,UnreadBell.tsx}`
- Modify: `app/(tabs)/index.tsx` (header right: `UnreadBell` → `/notifications`; polls `unreadCount` every 60 s when signed in), `app/(tabs)/_layout.tsx` (nothing), `src/features/feed/use-location.ts` (no change; reuse)

**Screens:**

- **Map tab**: full-screen `MapView` (initial region: last known location via `useApproxLocation({silent:true})` else Portugal centre 39.5,−8.0 zoomed out); `MapFilters` overlay chips: types (ALERT/FOUND/SIGHTING toggles, default all) and species (all/DOG/CAT/OTHER); `useMapItems({bbox, species, types})` keyed by the rounded bbox of the current region (`bbox.ts`: `regionToBbox(region) → string` rounded to 3 decimals, debounced 400 ms on `onRegionChangeComplete`; disabled when the region spans > 2° → show `Notice` "aproxima o mapa"); clustering in `clusters.ts` with `supercluster` (`radius: 60, maxZoom: 16`): `buildIndex(items)`, `clustersFor(index, bbox, zoom)`; `ClusterMarker` (count pill, tap → animate zoom in), `MapMarker` (colour by type: alert = primary, found = success, sighting = muted; small thumb when available; `accessibilityLabel` = title + type) → tap opens a bottom card with title/time/type and a button to `/alerts/[id]` or `/found/[id]`; legend; `truncated` → `Notice`. Persist filters in `map-store.ts` (zustand, session only).
- **`/profile/alert-zone`**: explanation (`zone.body`, `zone.privacyNote`), current zone or `zone.notSet`; `ZoneMap` (MapView with `Circle` of `radiusM`, draggable centre marker; "usar a minha localização" via `useApproxLocation` + `LocationCard` explanation); `RadiusChips` 1/2/5/10/20 km; enable `Switch`; save → `usePutZone` (invalidates `['zone']`); push section: state from `Notifications.getPermissionsAsync` → button `zone.pushAllow` with explanation `zone.pushExplain` before `requestPushPermission()` → then `registerForPush()`; `blocked` → `openSettings`.
- **`/notifications`**: infinite list of `NotificationRow` (text via `notification-text.ts`: `notificationText(n, t)` maps `notifications.types.<type>` with payload interpolation; unread dot; relative time); tap → mark read (`useMarkRead([id])`) and `router.push(routeForNotification(n.payload & type))`; header action "Marcar tudo como lido". Pull to refresh.

- [ ] **Step 1:** Tests: `clusters.test.ts` (10 points close together → 1 cluster at low zoom, 10 markers at zoom 16), `bbox.test.ts` (rounding, > 2° detection), `notification-text.test.ts`, `zone/queries.test.tsx` (put → cache updated, GET null handled).
- [ ] **Step 2:** Implement; `pnpm --filter mobile test lint typecheck` green.
- [ ] **Step 3: Commit** — `feat(mobile): map with clustering, alert zone with push opt-in, notifications inbox`.

---

### Task 13: Web — public alert page `/a/[slug]`

**Files:**

- Create: `apps/web/src/app/a/[slug]/page.tsx`, `apps/web/src/app/a/[slug]/opengraph-image.tsx`, `apps/web/src/app/a/[slug]/poster.pdf/route.ts`, `apps/web/src/app/api/alerts/[slug]/sightings/route.ts`, `apps/web/src/app/api/alerts/[slug]/have-it/route.ts`, `apps/web/src/components/{AlertMap.tsx,AlertMapClient.tsx,SightingForm.tsx,HaveItForm.tsx,ShareButtons.tsx,PhotoStrip.tsx,StatusBadge.tsx}`, `apps/web/src/lib/i18n.ts` (`t(key, vars)` over `ptPT` from `@patudos/shared/i18n`), `apps/web/src/lib/format.ts` (dates pt-PT Europe/Lisbon, euros), `apps/web/src/lib/api.ts` (+ `apiPost(path, body, { ip })` forwarding `X-Forwarded-For`), `apps/web/public/.gitkeep`, `apps/web/vitest.config.ts`, `apps/web/src/lib/format.test.ts`, `apps/web/src/lib/i18n.test.ts`
- Modify: `apps/web/package.json` (`leaflet`, `react-leaflet`, `-D @types/leaflet vitest`, `test` script), `apps/web/next.config.ts` (`images.remotePatterns` for `S3_PUBLIC_HOSTS` env or `unoptimized: true` — pick `unoptimized` plain `<img>` to keep MinIO simple, document why), `apps/web/.env.example` (`IP_FORWARD_ENABLED`, optional `NEXT_PUBLIC_OSM_TILES` default `https://tile.openstreetmap.org/{z}/{x}/{y}.png`), `apps/web/src/app/globals.css` (page styles, Leaflet CSS import via `import 'leaflet/dist/leaflet.css'` in the client component)
- Do **not** edit `packages/shared` in this task (parallel-safe); missing copy goes in `apps/web/src/lib/copy.ts`.

**Behaviour:**

- `page.tsx` (server component, `dynamic = 'force-dynamic'`): `apiGet('/v1/public/alerts/<slug>', publicAlertSchema)`; 404 → `notFound()`. Layout: status banner ("DESAPARECIDO" red / "ENCONTRADO" green when FOUND), animal name + species/breed/size/colours/sex, `PhotoStrip` (large variant `<img>`s with alt), last seen date (`format.ts`), description, reward, `AlertMap` (dynamic import `ssr:false` of `AlertMapClient`: Leaflet map with OSM tiles + attribution, last-seen marker, approximate sighting circles (300 m) with tooltips), two collapsible forms `SightingForm` ("Vi este animal": date-time input default now, map click to set pin or "usar a minha localização" (browser geolocation), note, hidden honeypot `website` input with `tabindex=-1 autocomplete=off` and CSS `position:absolute; left:-10000px`; POSTs to `/api/alerts/[slug]/sightings`; success/rate-limited/error messages) and `HaveItForm` ("Tenho este animal": note required, optional phone, optional location; POST `/api/alerts/[slug]/have-it`), `ShareButtons` (WhatsApp `https://wa.me/?text=<encoded text + url>`, Facebook `https://www.facebook.com/sharer/sharer.php?u=`, copy link, poster link `/a/<slug>/poster.pdf`). Hidden forms for FOUND alerts (show "Já foi encontrado 🎉").
- Route handlers: parse JSON, validate with shared zod (`createSightingBodySchema.extend({ website: z.string().optional() })` / have-it schema defined in `lib/api.ts`), forward to the API with `X-Forwarded-For: <request ip>` (`request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip')`; when absent, omit the header), map API status codes through (201/204/422/429), never expose `API_URL`.
- `poster.pdf/route.ts`: streams `GET /v1/public/alerts/:slug/poster.pdf` with the same headers.
- `generateMetadata`: title `"<name> desapareceu — Patudos"`, description with last seen date/area (no exact address), `openGraph.images` default (Next picks `opengraph-image.tsx`), `twitter.card = 'summary_large_image'`. `opengraph-image.tsx` uses `ImageResponse` (1200×630): photo (medium url) on the left, "DESAPARECIDO", name, species, last-seen date; text-only fallback when no photo.

- [ ] **Step 1:** `format.test.ts` (Lisbon time formatting, euros), `i18n.test.ts` (interpolation + missing key returns key); route handler test optional (`sightings/route.test.ts` with a mocked `fetch` asserting forwarded IP + honeypot passthrough).
- [ ] **Step 2:** Implement; `pnpm --filter web lint typecheck test build` green; manual check `docker compose up --build web` renders a seeded alert at `http://localhost:3001/a/<slug>` and both forms reach the API (check API logs / owner's sightings).
- [ ] **Step 3: Commit** — `feat(web): public alert page with map, anonymous sighting/have-it forms, sharing and OG image`.

---

### Task 14: Docs, full verification and phase commit

**Files:** `PLAN.md` (mark Fase 3 ✅ with date, add decisions 20–26 in §8 and risks in §9), `CLAUDE.md` (new modules, new env vars, outbox/push notes, web route handlers, `TRUST_PROXY` note, maps dev-build note: `react-native-maps` + `expo-notifications` require a fresh `pnpm --filter mobile android` build), `README`-level `.env.example` files reviewed.

- [ ] **Step 1:** PLAN.md §8 additions (in Portuguese): 20 zona de alerta determinística (`fuzzDeterministic`, seed userId+segredo, grelha 100 m); 21 avistamentos e encontrados guardam `location` + `publicLocation` (fuzz na escrita, nunca na leitura); 22 `Idempotency-Key` → `clientRequestId` único por utilizador, replay devolve o recurso original; 23 correspondências: `MatchStrategy` multi-provider, `runForFound` síncrono, `runForAlert` após resposta; 24 push: `PUSH_ENABLED`, recibos em memória + cron, limite diário contado em `Notification`; 25 web: formulários anónimos via route handlers com `X-Forwarded-For` + `TRUST_PROXY` (risco: spoof sem proxy real — §9); 26 `HAVE_IT` como `Sighting.kind` com `contactPhone` só para o dono; 27 chat: partilha de contactos simétrica por conversa; 28 mapa limitado a 2°×2° e 500 itens. §7 Fase 3 checklist all `[x]`.
- [ ] **Step 2:** Run from the root: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm format:check` (fix with `pnpm format`), then `docker compose down -v && docker compose up --build -d` and wait for healthy; `pnpm seed`; smoke: `curl localhost:3000/health`, `curl localhost:3000/v1/map?bbox=-8.75,41.05,-8.5,41.25`, `curl -I localhost:3001/a/<seeded slug>`, `curl -o /dev/null -w '%{content_type}' localhost:3000/v1/public/alerts/<slug>/poster.pdf`. Record the outputs in the final report.
- [ ] **Step 3: Commit** — `feat: phase 3 — lost & found alerts, sightings, found reports, matching, proximity push, chat, map, offline outbox, public web page and poster` with a body paragraph per area (API, Mobile, Web, Seed, Docs) in the style of the phase 2 commit.
