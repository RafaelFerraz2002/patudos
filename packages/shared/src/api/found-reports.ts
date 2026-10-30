import { z } from 'zod';
import { COLORS, CUSTODY, FOUND_REPORT_STATUS, SEX, SIZE, SPECIES } from '../enums.js';
import { photoSchema } from './media.js';
import { orgRefSchema } from './org-ref.js';
import { cursorPageSchema } from './pagination.js';
import { latLngSchema } from './social.js';
import { publicUserSchema } from './users.js';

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
  /**
   * The public organization holding the animal: set when the reporter is a verified
   * organization and `custody` is WITH_ME ("Está em <organização>"); else null.
   */
  heldAt: orgRefSchema.nullable(),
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
export type UpdateFoundReportBody = z.input<typeof updateFoundReportBodySchema>;

export const FOUND_ERROR_CODES = {
  FOUND_REPORT_NOT_FOUND: 'FOUND_REPORT_NOT_FOUND',
  FOUND_REPORT_NOT_OPEN: 'FOUND_REPORT_NOT_OPEN',
  FOUND_AT_IN_FUTURE: 'FOUND_AT_IN_FUTURE',
} as const;
