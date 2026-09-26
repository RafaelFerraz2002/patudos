import { type REPORT_ACTIONS, type Report } from '@patudos/shared';
import { ApiClientError } from '@/api/client';

export type ReportAction = (typeof REPORT_ACTIONS)[number];

/**
 * Which resolutions make sense for a report:
 * - DISMISS is always possible while the report is OPEN;
 * - HIDE_CONTENT for posts, comments, alerts, sightings and found reports that still exist
 *   and are not hidden (or resolved) yet — never for users or animals;
 * - SUSPEND_USER only when the target still has an identifiable user.
 * Resolved reports get no actions.
 */
export function availableActions(
  report: Pick<Report, 'status' | 'targetType' | 'target'>,
): ReportAction[] {
  if (report.status !== 'OPEN') return [];
  const actions: ReportAction[] = ['DISMISS'];
  const isContent = report.targetType !== 'USER' && report.targetType !== 'ANIMAL';
  if (isContent && report.target && !report.target.hidden) actions.push('HIDE_CONTENT');
  if (report.target?.user) actions.push('SUSPEND_USER');
  return actions;
}

/** Actions whose confirm button is styled as destructive. */
export function isDestructive(action: ReportAction): boolean {
  return action === 'SUSPEND_USER';
}

export interface ResolutionLabel {
  /** i18n key under `moderation.admin` for the status badge. */
  statusKey: 'moderation.admin.status.ACTIONED' | 'moderation.admin.status.DISMISSED';
  /** Moderator note stored with the resolution, if any. */
  note: string | null;
}

/** What to show for a report that is no longer open; null while it is still OPEN. */
export function resolutionLabel(
  report: Pick<Report, 'status' | 'resolution'>,
): ResolutionLabel | null {
  if (report.status === 'OPEN') return null;
  const note = report.resolution?.trim() ? report.resolution.trim() : null;
  return {
    statusKey:
      report.status === 'ACTIONED'
        ? 'moderation.admin.status.ACTIONED'
        : 'moderation.admin.status.DISMISSED',
    note,
  };
}

/** i18n key for a failed resolution (409 already resolved, 422 invalid action, 404 gone). */
export function resolveErrorKey(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === 'REPORT_ALREADY_RESOLVED' || err.statusCode === 409) {
      return 'moderation.admin.errors.REPORT_ALREADY_RESOLVED';
    }
    if (err.code === 'REPORT_NOT_FOUND' || err.statusCode === 404) {
      return 'moderation.admin.errors.REPORT_NOT_FOUND';
    }
    if (err.code === 'INVALID_ACTION' || err.statusCode === 422) {
      return 'moderation.admin.errors.INVALID_ACTION';
    }
    if (err.code === 'FORBIDDEN' || err.code === 'UNAUTHORIZED' || err.code === 'NETWORK_ERROR') {
      return `errors.${err.code}`;
    }
  }
  return 'moderation.admin.errors.generic';
}
