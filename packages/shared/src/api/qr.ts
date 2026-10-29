import { z } from 'zod';
import { alertSchema, CONTACT_REQUIRED_ISSUE, hasAnonymousContact } from './alerts.js';
import { publicAnimalSchema } from './animals.js';
import { phoneSchema } from './auth.js';
import { cursorPageSchema } from './pagination.js';
import { latLngSchema } from './social.js';
import { publicUserSchema } from './users.js';

export const QR_MESSAGE_MAX = 500;

/**
 * What the collar QR page shows about the animal. Deliberately narrower than
 * `publicAnimalSchema`: never `microchip`, `qrToken`, counters or the owner's contacts.
 */
export const publicQrAnimalSchema = publicAnimalSchema.pick({
  id: true,
  name: true,
  species: true,
  breed: true,
  sex: true,
  size: true,
  colors: true,
  distinctiveMarks: true,
  photos: true,
  owner: true,
});
export type PublicQrAnimal = z.infer<typeof publicQrAnimalSchema>;

/** `GET /public/qr/:token`. The token only ever appears in the URL, never in the body. */
export const publicQrPageSchema = z.object({
  animal: publicQrAnimalSchema,
  /** The animal's ACTIVE alert, public view (`isMine: false`); null when none. */
  activeAlert: alertSchema.nullable(),
  /** Deep link into the app (`patudos://q/<token>`). */
  appUrl: z.string(),
});
export type PublicQrPage = z.infer<typeof publicQrPageSchema>;

/**
 * "Encontrei este animal" from the QR page (`POST /public/qr/:token/found`), anonymous or
 * signed in. `contactPhone` and `location` are only ever shown to the animal owner.
 * `website` is a honeypot: humans never fill it.
 */
export const publicQrFoundBodySchema = z.object({
  message: z.string().trim().max(QR_MESSAGE_MAX).nullable().optional(),
  contactPhone: phoneSchema.nullable().optional(),
  location: latLngSchema.nullable().optional(),
  website: z.string().max(200).optional(),
});
export type PublicQrFoundBody = z.input<typeof publicQrFoundBodySchema>;

/**
 * The same find without a session (the web page, an app user signed out): a phone or a message
 * of at least ANONYMOUS_CONTACT_MESSAGE_MIN characters, or nobody can answer (`CONTACT_REQUIRED`).
 */
export const anonymousQrFoundBodySchema = publicQrFoundBodySchema.refine(
  (b) => hasAnonymousContact(b.message, b.contactPhone),
  CONTACT_REQUIRED_ISSUE,
);

/**
 * A find sent from the QR page, as the animal owner sees it (`GET /animals/:id/qr/scans`).
 * Owner-only by design: `location` is the exact point and `contactPhone` is private.
 * Nothing public ever lists scans.
 */
export const qrScanSchema = z.object({
  id: z.uuid(),
  animalId: z.uuid(),
  /** null = anonymous (web) or a deleted account. */
  scanner: publicUserSchema.nullable(),
  location: latLngSchema.nullable(),
  message: z.string().nullable(),
  contactPhone: z.string().nullable(),
  /** HAVE_IT sighting created on the animal's ACTIVE alert at scan time. */
  sightingId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
});
export type QrScan = z.infer<typeof qrScanSchema>;
export const qrScanPageSchema = cursorPageSchema(qrScanSchema);

/** Owner view of the animal's collar QR (`GET /animals/:id/qr`, `POST /animals/:id/qr/regenerate`). */
export const qrInfoSchema = z.object({
  token: z.string(),
  /** Public web URL encoded in the QR (`<WEB_URL>/q/<token>`). */
  url: z.string(),
  /**
   * API paths relative to the API base URL (`/v1/animals/<id>/qr.png`, `…/qr.pdf`), not
   * absolute URLs: clients prefix their API base URL and send the bearer token.
   */
  pngUrl: z.string(),
  pdfUrl: z.string(),
  scansCount: z.number().int(),
  lastScanAt: z.iso.datetime().nullable(),
});
export type QrInfo = z.infer<typeof qrInfoSchema>;

export const QR_ERROR_CODES = {
  QR_NOT_FOUND: 'QR_NOT_FOUND',
} as const;
