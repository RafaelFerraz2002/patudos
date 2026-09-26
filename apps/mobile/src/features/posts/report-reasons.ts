import { REPORT_REASONS } from '@patudos/shared';

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface ReportReasonOption {
  key: ReportReason;
  /** i18n key of the label (`social.report.reasons.<REASON>`). */
  labelKey: string;
}

/** i18n key for one reason. */
export function reportReasonKey(reason: ReportReason): string {
  return `social.report.reasons.${reason}`;
}

/**
 * Reasons in the order the sheet shows them — the shared contract's order, with OTHER always
 * last so the catch-all never hides a specific option.
 */
export function reportReasonOptions(): ReportReasonOption[] {
  const specific = REPORT_REASONS.filter((r) => r !== 'OTHER');
  const ordered: ReportReason[] = REPORT_REASONS.includes('OTHER')
    ? [...specific, 'OTHER']
    : [...specific];
  return ordered.map((key) => ({ key, labelKey: reportReasonKey(key) }));
}

/** Translates a report failure code into the i18n key of the message to show. */
export function reportErrorKey(code: string | null): string {
  if (code === 'ALREADY_REPORTED') return 'social.report.alreadyReported';
  return 'social.report.error';
}
