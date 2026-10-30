import { describe, expect, it } from 'vitest';
import { LEGAL_PATHS, LEGAL_VERSION, LEGAL_VERSIONS } from './legal.js';

describe('legal version', () => {
  it('is a YYYY-MM-DD date listed in LEGAL_VERSIONS', () => {
    expect(LEGAL_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(LEGAL_VERSIONS).toContain(LEGAL_VERSION);
  });

  it('keeps every listed version in date format', () => {
    for (const v of LEGAL_VERSIONS) expect(v).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('points the account deletion request at the privacy page anchor', () => {
    expect(LEGAL_PATHS).toEqual({
      privacy: '/privacidade',
      terms: '/termos',
      deleteAccount: '/privacidade#apagar-conta',
    });
  });
});
