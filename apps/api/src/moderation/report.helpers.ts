import { type ResolveReportBody } from '@patudos/shared';

/** Longest excerpt a moderator sees in the queue (caption, comment body, name). */
export const REPORT_EXCERPT_MAX = 140;
/** Shown when a post has no caption so the queue row is never blank. */
export const EMPTY_CAPTION_EXCERPT = '(sem legenda)';

/** Error code for a resolution action that does not fit the target (e.g. HIDE_CONTENT on a USER). */
export const INVALID_ACTION = 'INVALID_ACTION';

/**
 * Collapses whitespace and cuts `text` to at most `REPORT_EXCERPT_MAX` characters
 * (with an ellipsis when truncated). Empty text falls back to `fallback`.
 */
export function excerpt(
  text: string | null | undefined,
  fallback = EMPTY_CAPTION_EXCERPT,
): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  const chars = Array.from(clean);
  if (chars.length <= REPORT_EXCERPT_MAX) return clean;
  return `${chars.slice(0, REPORT_EXCERPT_MAX - 1).join('')}…`;
}

/** `resolution` column: the action, plus the moderator's note when there is one. */
export function buildResolution(
  action: ResolveReportBody['action'],
  note: string | null | undefined,
): string {
  const trimmed = note?.trim();
  return trimmed ? `${action}: ${trimmed}` : action;
}
