# Phase 4 — Coleira QR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every animal gets a printable QR collar tag (PNG + PDF, regenerable token) that opens a public page `/q/[token]` showing the animal, its active alert, and an "Encontrei este animal" form that notifies the owner; owners see a QR screen and an inbox of scans in the app.

**Architecture:** A new `qr` API module reuses the phase-3 pieces (pdfkit + qrcode renderer, public module conventions with honeypot/IP hash/rate limit, `NotificationsService`, `SightingsService`, chat contexts). A `QrScan` table records finds; when the animal has an ACTIVE alert the find is also stored as a HAVE_IT sighting so the alert owner's existing flow shows it. Web `/q/[token]` mirrors `/a/[slug]`; mobile adds an owner QR screen, a scans inbox entry, and a deep-link screen for signed-in scanners.

**Tech Stack:** as phase 3 (NestJS 12 ESM + Prisma 7, Expo SDK 57, Next.js 16, shared zod/i18n, pdfkit + qrcode).

**Spec:** `PLAN.md` §3 (`QrScan`), §6 (QR endpoints), §7 "Fase 4"; `CLAUDE.md` conventions.

## Global Constraints

Same as the phase 3 plan (`docs/superpowers/plans/2026-09-26-phase-3-lost-and-found.md` → Global Constraints), plus:

- `qrToken` is serialised only in the owner animal DTO; public responses never contain it, and the public QR page identifies the animal by token only in the URL.
- Public QR responses expose: name, species, breed, sex, size, colours, distinctive marks, photos, owner `displayName` (no id? — expose `owner: publicUserSchema` as `/public/alerts` already does), active alert summary. Never microchip, phone, email, exact scan locations, `ipHash`.
- Anonymous `POST /public/qr/:token/found` is rate-limited with `PublicThrottle` (5/h per IP), honeypot `website`, IP hashed with `IP_HASH_SECRET`.
- Regenerating the token invalidates the old URL immediately (404) and must be confirmed in the app.
- Scan `location` is exact only for the owner; nothing public ever lists scans.

## Review Focus

1. Public QR page for an animal whose owner deleted their account → 404, not 500 (Task 2 test).
2. `POST /public/qr/:token/found` while the animal has an ACTIVE alert → one `QrScan` **and** one HAVE_IT sighting, one push each type? No: exactly one push (`QR_SCAN`), the HAVE_IT sighting is created without its own notification (Task 2 test).
3. Old token after regeneration → 404 on `/public/qr/:old` and on the web page; the PNG/PDF now encode the new URL (Task 2 + 3 tests).
4. Scanner signed in and blocked by the owner → the QR page still renders (public), but "Contactar dono" → 404 `CONTEXT_NOT_FOUND` (Task 2 test).
5. Web form submitted twice quickly (double tap) → two scans (no idempotency for anonymous) but the rate limit caps abuse; UI disables the button while submitting (Task 3).

---

### Task 1: Schema, shared contracts and i18n

**Files:**

- Modify: `apps/api/prisma/schema.prisma` (+ migration `20260927120000_phase4_qr_scan`), `packages/shared/src/enums.ts`, `packages/shared/src/api/animals.ts`, `packages/shared/src/api/chat.ts`, `packages/shared/src/i18n/{pt-PT,en}/{notifications,animals}.ts`, `apps/api/src/chat/dto/chat.dto.ts` (`CHAT_START_CONTEXTS`)
- Create: `packages/shared/src/api/qr.ts`
- Test: `packages/shared/src/i18n/i18n.test.ts` (parity), `apps/api/src/config/env.spec.ts` unchanged

**Interfaces (produces):**

```prisma
model QrScan {
  id String @id @default(uuid()) @db.Uuid
  animalId String @db.Uuid
  animal Animal @relation(fields: [animalId], references: [id], onDelete: Cascade)
  scannerId String? @db.Uuid            // signed-in scanner, null = anonymous
  scanner User? @relation("QrScanner", fields: [scannerId], references: [id], onDelete: SetNull)
  location Unsupported("geography(Point,4326)")?
  message String?
  contactPhone String?
  ipHash String?
  sightingId String? @db.Uuid           // HAVE_IT sighting created when an alert was active
  createdAt DateTime @default(now())
  @@index([animalId, createdAt(sort: Desc), id(sort: Desc)])
}
```

`NotificationType` + `NOTIFICATION_TYPES` gain `QR_SCAN` (payload `{ animalId, scanId, animalName, hasContact: boolean }`; migration `ALTER TYPE "NotificationType" ADD VALUE 'QR_SCAN'`). GiST index on `QrScan.location`.

`packages/shared/src/api/qr.ts`:

```ts
export const QR_MESSAGE_MAX = 500;
export const publicQrAnimalSchema = publicAnimalSchema.pick({
  id,
  name,
  species,
  breed,
  sex,
  size,
  colors,
  distinctiveMarks,
  photos,
  owner,
}); // owner = publicUserSchema
export const publicQrPageSchema = z.object({
  animal: publicQrAnimalSchema,
  activeAlert: alertSchema.nullable(), // public view (isMine false)
  appUrl: z.string(), // `patudos://q/<token>`
});
export const publicQrFoundBodySchema = z.object({
  message: z.string().trim().max(QR_MESSAGE_MAX).nullable().optional(),
  contactPhone: phoneSchema.nullable().optional(),
  location: latLngSchema.nullable().optional(),
  website: z.string().max(200).optional(),
});
export const qrScanSchema = z.object({
  id,
  animalId,
  scanner: publicUserSchema.nullable(),
  location: latLngSchema.nullable(),
  message,
  contactPhone,
  sightingId: z.uuid().nullable(),
  createdAt,
});
export const qrScanPageSchema = cursorPageSchema(qrScanSchema);
export const qrInfoSchema = z.object({
  token: z.string(),
  url: z.string(),
  pngUrl: z.string(),
  pdfUrl: z.string(),
  scansCount: z.number().int(),
  lastScanAt: z.iso.datetime().nullable(),
});
export const QR_ERROR_CODES = { QR_NOT_FOUND: 'QR_NOT_FOUND' } as const;
```

`createConversationBodySchema.contextType` widens to `['ALERT','FOUND_REPORT','QR_SCAN']` (contextId = animalId); `CHAT_START_CONTEXTS` likewise.

i18n (pt-PT + en): `qr.{title,subtitle,explain,download,share,print,regenerate,regenerateTitle,regenerateBody,regenerateConfirm,regenerated,scans,scansEmpty,scansEmptyBody,scanAnonymous,scanWithContact,call,openAlert,tagTitle:'Encontraste-me?',tagBody:'Lê o código para avisar o meu dono.',found.{title,body,message,messagePlaceholder,phone,location,submit,thanks,openInApp,activeAlertBanner}}`, `notifications.types.QR_SCAN:'Alguém leu o QR de {{animalName}}'`, `notifications.pushTitle.QR_SCAN`, `chat.aboutQr:'Leitura do QR de {{name}}'`, `errors.QR_NOT_FOUND`.

- [ ] Steps: write the schema + migration (hand-check SQL), regenerate the client, extend enums/schemas/i18n, `pnpm --filter @patudos/shared test build`, `pnpm typecheck` across the repo (the mobile `ICON` map and `notification-text` will fail on the new type — fix with placeholder entries here so typecheck stays green; Task 4 completes them), `pnpm test:e2e` (migration applies), commit `feat: phase 4 foundation — QrScan model, QR contracts and i18n`.

### Task 2: API `qr` module (owner + public) and chat context

**Files:**

- Create: `apps/api/src/qr/qr.module.ts`, `qr.service.ts`, `qr.geo.repository.ts`, `qr-tag.service.ts` (PNG + PDF tag: 60×90 mm label with name, "Encontraste-me?", QR, URL; A4 sheet variant with 8 labels is optional), `qr.controller.ts` (`@Controller('animals')`: `GET :id/qr` → `qrInfoSchema`, `GET :id/qr.png`, `GET :id/qr.pdf`, `POST :id/qr/regenerate` → `qrInfoSchema`, `GET :id/qr/scans`), `public-qr.controller.ts` (`@Controller('public/qr')`, `@Public()`: `GET :token`, `POST :token/found` with `PublicThrottle`), `dto/qr.dto.ts`, `qr.mapper.ts`
- Modify: `apps/api/src/app.module.ts`, `public.module.ts` or new module wiring (`QrModule` imports `AnimalsModule`, `AlertsModule`, `PdfModule`), `chat/conversations.service.ts` (`contextOwner` + `readContexts` for `QR_SCAN`: owner = animal owner, title = animal name, thumb = first photo; scanner must not be the owner → 422 `CANNOT_CHAT_WITH_SELF`; blocked → 404), `notifications/notification-copy.ts` (nothing if generic), `users/users.service.ts` (export: `qrScans` for own animals; delete cascades), `moderation/reports.service.ts` (no new target — scans are reported via the sighting/user), `test/helpers.ts` (`createTestQrScan`)
- Test: `apps/api/src/qr/qr-tag.service.spec.ts`, `test/qr.e2e-spec.ts`, extend `test/privacy.e2e-spec.ts` (public QR page + `qrToken` never in any public body) and `test/public-rate-limit.e2e-spec.ts` (`/public/qr/:token/found` 429)

**Behaviour:**

- `GET /public/qr/:token`: animal by `qrToken` (404 `QR_NOT_FOUND` for unknown/regenerated; also when the owner is suspended → 404), `activeAlert` = the ACTIVE alert's public DTO or null, `appUrl`.
- `POST /public/qr/:token/found`: honeypot → 204; else create `QrScan` (`scannerId` from `OptionalUser`, `ipHash` for anonymous, `location` exact via geo repo); if an ACTIVE alert exists → `SightingsService.create(alert.id, scannerId ?? null, { seenAt: now, location: location ?? lastSeen, note: message }, { kind: 'HAVE_IT', contactPhone, ipHash, skipNotify: true })` (add the `skipNotify` option) and store `sightingId`; after response `notifyUser(ownerId, 'QR_SCAN', { animalId, scanId, animalName, hasContact: !!contactPhone })`; 201 `{ id }`.
- Owner routes: 404 for non-owners (`AnimalsService.findOrThrow({ id, ownerId })` — expose a public wrapper), PNG via `QRCode.toBuffer(url, { width: 1024, margin: 2 })` with `Content-Type: image/png`, `Cache-Control: private, no-store`; PDF via `QrTagService.render(animal, url, locale)`; regenerate = `makeQrToken()` with P2002 retry, returns the new info; scans list cursor-paginated newest first, exact `location`, `contactPhone`, `scanner` public DTO.
- e2e list: public page shape and privacy (no `qrToken`, no microchip/phone), 404 unknown, found: 201 + `QrScan` row + owner notification (`flushBackgroundJobs`) + HAVE_IT sighting when alert active (and none when not) + exactly one notification, honeypot 204, anonymous vs signed-in scanner, regenerate → old token 404 + new PNG differs, owner-only routes 404 for others, scans list pagination + `contactPhone` visible to owner only, chat start with `QR_SCAN` (scanner ↔ owner; owner self → 422; blocked → 404; `contextTitle` = animal name), export contains `qrScans`, rate limit 429, privacy sweep additions.
- Commit `feat(api): QR collar — tag PNG/PDF, token regeneration, public QR page and finds, scan inbox`.

### Task 3: Web `/q/[token]`

**Files:**

- Create: `apps/web/src/app/q/[token]/page.tsx`, `opengraph-image.tsx`, `apps/web/src/app/api/qr/[token]/found/route.ts` (+ `route.test.ts`), `apps/web/src/lib/qr.ts` (`getPublicQr = cache(...)`, title/description helpers), `apps/web/src/components/QrFoundForm.tsx` (thin wrapper over `HaveItForm` after giving it `url`, `initialCenter?` (default Portugal centre, map optional until "usar a minha localização"/click), `messageField` labels)
- Modify: `apps/web/src/components/HaveItForm.tsx` (props `url`, optional `initialCenter`, label overrides), `apps/web/src/lib/copy.ts` (`qr` section), `apps/web/src/app/not-found.tsx` (generic copy), `docs` links
- Test: route test (forwarding, honeypot, 422/429/404), `lib/qr.test.ts` (title/description), Playwright `e2e/qr.spec.ts` (page renders, form 201, honeypot, 404 after a regenerate done through the API with an owner token from the seed account)

**Behaviour:** page shows photo strip, name + attributes, owner first name only? (use `owner.displayName`), an alert banner when `activeAlert` (status badge + link to `/a/[slug]` + "Vi este animal" link), the found form, "Abrir na app" (`appUrl`) and share buttons (WhatsApp/Facebook with `qr.found.shareText`); `generateMetadata` without coordinates; `Cache-Control` from the API passthrough. Commit `feat(web): public QR page /q/[token] with "Encontrei este animal"`.

### Task 4: Mobile — QR screen, scans inbox, deep link

**Files:**

- Create: `app/animals/[id]/qr.tsx` (+ `src/features/qr/{queries,QrPreview,ScanRow,use-qr-actions,keys}.ts(x)`), `app/q/[token].tsx` (deep-link screen: public info via `GET /public/qr/:token`, active alert card → `/alerts/[id]`, "Contactar dono" → `chatApi.start({ contextType: 'QR_SCAN', contextId: animal.id })` when signed in, "Encontrei este animal" → in-app form posting to `/public/qr/:token/found` with the bearer so `scannerId` is set), `src/api/qr.ts`
- Modify: `app/animals/[id]/index.tsx` (owner: "Coleira QR" button with `scansCount` badge), `src/features/notifications/{NotificationRow,notification-text}.ts(x)` (`QR_SCAN` icon + text), `src/notifications/handle-notification.ts` (`QR_SCAN` → `/animals/[animalId]/qr`), `app.config.ts` (scheme already `patudos`; add `intentFilters` for `https://<WEB_HOST>/q/*` as an Android App Link placeholder, documented), `src/features/profile/*` nothing
- Test: `qr/queries.test.tsx` (regenerate updates cache + invalidates animal detail), `notification-text.test.ts` + `handle-notification.test.ts` (new type), `use-qr-actions.test.ts` (share PDF path)

**Behaviour:** QR screen shows the PNG (downloaded with the bearer into cache, rendered with `expo-image`), the URL, buttons: "Partilhar/Imprimir chapa (PDF)" (download + `expo-sharing`, like the poster), "Regenerar código" (`ActionSheet` confirm: old tags stop working), scans list (relative time, anonymous/with-contact labels, call button, message, `openAlert` when `sightingId`), empty/loading/error states, ≥ 44 pt targets, labels, no literals. Commit `feat(mobile): QR collar screen, scan inbox and QR deep link`.

### Task 5: Seed, docs, verification

- Seed: one scan on Bolinhas (anonymous, with contact) + one by Rui; PLAN.md §7 Fase 4 `[x]`, §8 decisions (QR find = QrScan + HAVE_IT sighting when alert active; single QR_SCAN push; token regenerable, old URL 404; anonymous finds not idempotent), §6 endpoint list; CLAUDE.md (qr module, `/q` page, deep link); `docs/testar-no-telemovel.md` checklist gains the QR flow (print the PNG or show it on another screen and scan it with the S24 camera).
- Verification: root `pnpm lint typecheck test`, `pnpm test:e2e`, web build + Playwright, mobile Jest, Maestro `qr.yaml` flow (open animal → Coleira QR → share sheet appears; regenerate), and the "definição de concluído" pass on the emulator **and** the S24: QR page opens from the camera, find notifies the owner (push on device), inbox tap deep-links to the QR screen.
- Commit `docs: phase 4 — Coleira QR concluída`.
