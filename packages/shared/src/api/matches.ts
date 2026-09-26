import { z } from 'zod';
import { alertSchema } from './alerts.js';
import { foundReportSchema } from './found-reports.js';
import { cursorPageSchema } from './pagination.js';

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
export type MatchReasonCode = (typeof MATCH_REASON_CODES)[number];

/** An i18n code (`matches.reasons.<code>`) plus its interpolation params. */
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
