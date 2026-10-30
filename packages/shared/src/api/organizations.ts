import { z } from 'zod';
import {
  COLORS,
  CUSTODY,
  ORGANIZATION_KINDS,
  ORGANIZATION_VERIFICATION_STATUS,
  SEX,
  SIZE,
  SPECIES,
} from '../enums.js';
import { phoneSchema } from './auth.js';
import { photoSchema } from './media.js';
import { cursorPageSchema, cursorQuerySchema } from './pagination.js';
import { latLngSchema, nearbyFeedQuerySchema } from './social.js';

export { orgRefSchema, type OrgRef } from './org-ref.js';

export const ORG_NAME_MIN = 2;
export const ORG_NAME_MAX = 80;
export const ORG_DESCRIPTION_MAX = 1000;
export const ORG_ADDRESS_MIN = 5;
export const ORG_ADDRESS_MAX = 200;
export const ORG_WEBSITE_MAX = 200;
export const ORG_EMAIL_MAX = 254;
export const ORG_OPENING_HOURS_MAX = 500;
export const ORG_REASON_MIN = 10;
export const ORG_REASON_MAX = 500;
/** Found reports listed on the public web page of an organization. */
export const ORG_PAGE_FOUND_REPORTS = 20;

/**
 * Portuguese tax number (NIF): 9 digits whose last one is the check digit — the weighted sum
 * of the first eight (weights 9..2) mod 11; remainder 0 or 1 → 0, otherwise 11 − remainder.
 */
export function isValidNif(value: string): boolean {
  if (!/^\d{9}$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 8; i += 1) sum += Number(value[i]) * (9 - i);
  const remainder = sum % 11;
  const check = remainder < 2 ? 0 : 11 - remainder;
  return check === Number(value[8]);
}

/** `http:`/`https:` URLs only (no `javascript:`, `data:`, `ftp:`…). */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0;
  } catch {
    return false;
  }
}

const websiteSchema = z.string().trim().max(ORG_WEBSITE_MAX).refine(isHttpUrl, 'website');
const nifSchema = z.string().trim().refine(isValidNif, 'nif');

/** `POST /me/organization`. Optional fields accept `null` to clear them (on PATCH). */
export const organizationInputSchema = z.object({
  kind: z.enum(ORGANIZATION_KINDS),
  name: z.string().trim().min(ORG_NAME_MIN).max(ORG_NAME_MAX),
  description: z.string().trim().max(ORG_DESCRIPTION_MAX).nullable().optional(),
  addressText: z.string().trim().min(ORG_ADDRESS_MIN).max(ORG_ADDRESS_MAX),
  /** Exact and public: it is a business address, not a home (decision O5). */
  location: latLngSchema,
  phone: phoneSchema,
  website: websiteSchema.nullable().optional(),
  contactEmail: z.email().max(ORG_EMAIL_MAX).nullable().optional(),
  /** Free text, may span several lines. */
  openingHours: z.string().trim().max(ORG_OPENING_HOURS_MAX).nullable().optional(),
  logoPhotoId: z.uuid().nullable().optional(),
  /** Private: only the organization itself, admins and the data export see it. */
  nif: nifSchema.nullable().optional(),
});
export type OrganizationInput = z.input<typeof organizationInputSchema>;
/** `PATCH /me/organization`: any subset of the request fields. */
export const organizationPatchSchema = organizationInputSchema.partial();
export type OrganizationPatch = z.input<typeof organizationPatchSchema>;

/** What anyone sees about a verified organization. No NIF, account email, user id or status. */
export const publicOrganizationSchema = z.object({
  id: z.uuid(),
  publicSlug: z.string(),
  kind: z.enum(ORGANIZATION_KINDS),
  name: z.string(),
  description: z.string().nullable(),
  addressText: z.string(),
  location: latLngSchema,
  phone: z.string(),
  website: z.string().nullable(),
  contactEmail: z.string().nullable(),
  openingHours: z.string().nullable(),
  logo: photoSchema.nullable(),
  verifiedAt: z.iso.datetime(),
});
export type PublicOrganization = z.infer<typeof publicOrganizationSchema>;

export const nearbyOrganizationSchema = publicOrganizationSchema.extend({
  /** One decimal (the point is public, so there is nothing to hide). */
  distanceKm: z.number(),
});
export type NearbyOrganization = z.infer<typeof nearbyOrganizationSchema>;
export const nearbyOrganizationPageSchema = cursorPageSchema(nearbyOrganizationSchema);

/** `GET /organizations/nearby`: ordered by distance (cursor is opaque). */
export const nearbyOrganizationsQuerySchema = nearbyFeedQuerySchema.extend({
  kind: z.enum(ORGANIZATION_KINDS).optional(),
});
export type NearbyOrganizationsQuery = z.input<typeof nearbyOrganizationsQuerySchema>;

/** The organization's own view (`GET /me/organization`). */
export const ownOrganizationSchema = publicOrganizationSchema.extend({
  /** Null until verified (and again after going back to review or being rejected). */
  verifiedAt: z.iso.datetime().nullable(),
  nif: z.string().nullable(),
  verificationStatus: z.enum(ORGANIZATION_VERIFICATION_STATUS),
  rejectionReason: z.string().nullable(),
  /** Last (re)submission for review. */
  submittedAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  /** Web page `/o/<slug>` (only reachable while VERIFIED); the app shares it as is. */
  shareUrl: z.url(),
});
export type OwnOrganization = z.infer<typeof ownOrganizationSchema>;

/** Admin queue item: the organization plus who asked for it. */
export const adminOrganizationSchema = ownOrganizationSchema.extend({
  requester: z.object({
    id: z.uuid(),
    displayName: z.string(),
    email: z.string(),
    status: z.enum(['ACTIVE', 'SUSPENDED']),
    createdAt: z.iso.datetime(),
  }),
  /** Version of the row: an APPROVE sends it back as `expectedUpdatedAt`. */
  updatedAt: z.iso.datetime(),
});
export type AdminOrganization = z.infer<typeof adminOrganizationSchema>;
export const adminOrganizationPageSchema = cursorPageSchema(adminOrganizationSchema);

export const adminOrganizationsQuerySchema = cursorQuerySchema.extend({
  status: z.enum(ORGANIZATION_VERIFICATION_STATUS).default('PENDING'),
});
export type AdminOrganizationsQuery = z.input<typeof adminOrganizationsQuerySchema>;

export const ADMIN_ORGANIZATION_ACTIONS = ['APPROVE', 'REJECT'] as const;
export type AdminOrganizationAction = (typeof ADMIN_ORGANIZATION_ACTIONS)[number];

/**
 * `PATCH /admin/organizations/:id`. `reason` is required to reject (or revoke).
 * `expectedUpdatedAt` (the `updatedAt` the admin reviewed) is required to approve: an edit by
 * the owner in between gives 409 ORG_CHANGED, so the badge never lands on unseen data.
 */
export const adminOrganizationActionSchema = z
  .object({
    action: z.enum(ADMIN_ORGANIZATION_ACTIONS),
    reason: z.string().trim().min(ORG_REASON_MIN).max(ORG_REASON_MAX).optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
  })
  .refine((v) => v.action !== 'REJECT' || v.reason !== undefined, {
    message: 'reason',
    path: ['reason'],
  })
  .refine((v) => v.action !== 'APPROVE' || v.expectedUpdatedAt !== undefined, {
    message: 'expectedUpdatedAt',
    path: ['expectedUpdatedAt'],
  });
export type AdminOrganizationActionBody = z.input<typeof adminOrganizationActionSchema>;

/**
 * An OPEN found report on the organization's public page. No location: the animal is at the
 * organization's address.
 */
export const publicOrgFoundReportSchema = z.object({
  id: z.uuid(),
  species: z.enum(SPECIES),
  size: z.enum(SIZE),
  colors: z.array(z.enum(COLORS)),
  sex: z.enum(SEX),
  custody: z.enum(CUSTODY),
  note: z.string().nullable(),
  foundAt: z.iso.datetime(),
  photos: z.array(photoSchema),
});
export type PublicOrgFoundReport = z.infer<typeof publicOrgFoundReportSchema>;

/** `GET /public/organizations/:slug` (web page `/o/[slug]`). */
export const publicOrganizationPageSchema = z.object({
  organization: publicOrganizationSchema,
  foundReports: z.array(publicOrgFoundReportSchema),
});
export type PublicOrganizationPage = z.infer<typeof publicOrganizationPageSchema>;

export const ORGANIZATION_ERROR_CODES = {
  ORG_NOT_FOUND: 'ORG_NOT_FOUND',
  ORG_ALREADY_EXISTS: 'ORG_ALREADY_EXISTS',
  ORG_INVALID_TRANSITION: 'ORG_INVALID_TRANSITION',
  ORG_CHANGED: 'ORG_CHANGED',
} as const;
