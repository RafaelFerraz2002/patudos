import { LEGAL_PATHS, LEGAL_VERSION } from '@patudos/shared';
import { describe, expect, it } from 'vitest';
import { formatLegalDate } from './format';
import { legalMetadata } from './metadata';
import { privacyPolicy } from './privacy';

describe('formatLegalDate', () => {
  it('writes a calendar date in pt-PT words', () => {
    expect(formatLegalDate('2026-10-30')).toBe('30 de outubro de 2026');
    expect(formatLegalDate('2027-01-05')).toBe('5 de janeiro de 2027');
    expect(formatLegalDate('2028-02-29')).toBe('29 de fevereiro de 2028');
    expect(formatLegalDate('2026-12-31')).toBe('31 de dezembro de 2026');
  });

  it('formats the current legal version', () => {
    expect(formatLegalDate(LEGAL_VERSION)).toMatch(/^\d{1,2} de [a-zç]+ de \d{4}$/);
  });

  it('does not depend on the time zone', () => {
    const tz = process.env.TZ;
    try {
      process.env.TZ = 'America/Sao_Paulo';
      expect(formatLegalDate('2026-10-30')).toBe('30 de outubro de 2026');
      process.env.TZ = 'Pacific/Kiritimati';
      expect(formatLegalDate('2026-10-30')).toBe('30 de outubro de 2026');
    } finally {
      process.env.TZ = tz;
    }
  });

  it('rejects anything that is not a real YYYY-MM-DD date', () => {
    for (const bad of [
      '2026-13-01',
      '2026-02-30',
      '2027-02-29',
      '30-10-2026',
      '2026-10-30T00:00',
      '',
    ])
      expect(() => formatLegalDate(bad)).toThrow();
  });
});

describe('legalMetadata', () => {
  it('sets the title, description and canonical path', () => {
    const meta = legalMetadata(privacyPolicy, LEGAL_PATHS.privacy, true);
    expect(meta.title).toEqual({ absolute: 'Política de privacidade — Patudos' });
    expect(meta.description).toBe(privacyPolicy.description);
    expect(meta.alternates).toEqual({ canonical: '/privacidade' });
  });

  it('is noindex while the texts are a draft, indexable after', () => {
    expect(legalMetadata(privacyPolicy, LEGAL_PATHS.privacy, true).robots).toEqual({
      index: false,
      follow: false,
    });
    expect(legalMetadata(privacyPolicy, LEGAL_PATHS.privacy, false).robots).toBeUndefined();
  });
});
