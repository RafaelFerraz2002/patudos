import { z } from 'zod';

/**
 * Every API error has this shape. `code` is stable and is what clients translate;
 * `message` is a developer-facing English string.
 */
export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export const validationIssueSchema = z.object({
  field: z.string(),
  constraints: z.array(z.string()),
});
export type ValidationIssue = z.infer<typeof validationIssueSchema>;

/** Error codes that are not tied to a single domain module. */
export const COMMON_ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR',
  /** Anonymous "have it" / collar find with neither a phone nor a long enough message. */
  CONTACT_REQUIRED: 'CONTACT_REQUIRED',
} as const;
export type CommonErrorCode = (typeof COMMON_ERROR_CODES)[keyof typeof COMMON_ERROR_CODES];
