import { z } from 'zod';
import { cursorPageSchema, cursorQuerySchema } from './pagination.js';
import { publicUserSchema } from './users.js';

export const REPORT_TARGET_TYPES = [
  'POST',
  'COMMENT',
  'USER',
  'ANIMAL',
  'ALERT',
  'SIGHTING',
  'FOUND_REPORT',
] as const;
export const REPORT_REASONS = [
  'SPAM',
  'ABUSE',
  'SCAM',
  'INAPPROPRIATE',
  'ANIMAL_WELFARE',
  'OTHER',
] as const;
export const REPORT_STATUSES = ['OPEN', 'ACTIONED', 'DISMISSED'] as const;
export const REPORT_ACTIONS = ['DISMISS', 'HIDE_CONTENT', 'SUSPEND_USER'] as const;

export const createReportBodySchema = z.object({
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.uuid(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).optional(),
});
export type CreateReportBody = z.infer<typeof createReportBodySchema>;

/** What the moderator sees. `target` is a best-effort snapshot; null when already deleted. */
export const reportSchema = z.object({
  id: z.uuid(),
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: z.uuid(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().nullable(),
  status: z.enum(REPORT_STATUSES),
  reporter: publicUserSchema,
  target: z
    .object({
      /** Caption, comment body, display name or animal name. */
      excerpt: z.string(),
      /** Owner/author of the reported content. */
      user: publicUserSchema.nullable(),
      hidden: z.boolean(),
    })
    .nullable(),
  resolution: z.string().nullable(),
  reviewedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type Report = z.infer<typeof reportSchema>;

export const reportPageSchema = cursorPageSchema(reportSchema);
export const adminReportsQuerySchema = cursorQuerySchema.extend({
  status: z.enum(REPORT_STATUSES).default('OPEN'),
});

export const resolveReportBodySchema = z.object({
  action: z.enum(REPORT_ACTIONS),
  note: z.string().trim().max(500).optional(),
});
export type ResolveReportBody = z.infer<typeof resolveReportBodySchema>;

export const MODERATION_ERROR_CODES = {
  REPORT_NOT_FOUND: 'REPORT_NOT_FOUND',
  ALREADY_REPORTED: 'ALREADY_REPORTED',
  CANNOT_REPORT_SELF: 'CANNOT_REPORT_SELF',
  CANNOT_BLOCK_SELF: 'CANNOT_BLOCK_SELF',
  REPORT_ALREADY_RESOLVED: 'REPORT_ALREADY_RESOLVED',
} as const;
