import { REPORT_REASONS } from '@patudos/shared';
import { en, ptPT } from '@patudos/shared/i18n';
import { reportErrorKey, reportReasonKey, reportReasonOptions } from './report-reasons';

function lookup(dict: Record<string, unknown>, key: string): unknown {
  return key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], dict);
}

describe('reportReasonOptions', () => {
  it('lists every contract reason exactly once, with OTHER last', () => {
    const keys = reportReasonOptions().map((o) => o.key);
    expect([...keys].sort()).toEqual([...REPORT_REASONS].sort());
    expect(new Set(keys).size).toBe(REPORT_REASONS.length);
    expect(keys[keys.length - 1]).toBe('OTHER');
  });

  it('keeps the contract order for the specific reasons', () => {
    const specific = reportReasonOptions()
      .map((o) => o.key)
      .filter((k) => k !== 'OTHER');
    expect(specific).toEqual(REPORT_REASONS.filter((k) => k !== 'OTHER'));
  });

  it('maps each reason to a label that exists in both dictionaries', () => {
    for (const option of reportReasonOptions()) {
      expect(option.labelKey).toBe(reportReasonKey(option.key));
      expect(typeof lookup(ptPT, option.labelKey)).toBe('string');
      expect(typeof lookup(en, option.labelKey)).toBe('string');
    }
  });
});

describe('reportErrorKey', () => {
  it('distinguishes duplicates from generic failures', () => {
    expect(reportErrorKey('ALREADY_REPORTED')).toBe('social.report.alreadyReported');
    expect(reportErrorKey('RATE_LIMITED')).toBe('social.report.error');
    expect(reportErrorKey(null)).toBe('social.report.error');
    expect(typeof lookup(ptPT, reportErrorKey(null))).toBe('string');
  });
});
