import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatEuros } from './format';

/** Intl uses non-breaking spaces as group separators; compare with plain spaces. */
const plain = (s: string) => s.replace(/[  ]/g, ' ');

describe('formatDate', () => {
  it('is the Lisbon calendar day', () => {
    expect(formatDate('2026-08-31T23:30:00.000Z')).toBe('1 de setembro de 2026');
  });
});

describe('formatDateTime', () => {
  it('formats in Lisbon summer time (UTC+1)', () => {
    expect(formatDateTime('2026-07-01T12:00:00.000Z')).toBe('1 de julho de 2026 às 13:00');
  });

  it('formats in Lisbon winter time (UTC+0)', () => {
    expect(formatDateTime('2026-01-15T12:05:00.000Z')).toBe('15 de janeiro de 2026 às 12:05');
  });

  it('crosses midnight in Lisbon, not in UTC', () => {
    expect(formatDateTime('2026-08-31T23:30:00.000Z')).toBe('1 de setembro de 2026 às 00:30');
  });
});

describe('formatEuros', () => {
  it('drops the decimals of whole amounts', () => {
    expect(formatEuros(5000)).toBe('50');
  });

  it('keeps two decimals with a comma', () => {
    expect(formatEuros(5050)).toBe('50,50');
  });

  it('groups thousands the pt-PT way', () => {
    expect(plain(formatEuros(1_500_000))).toBe('15 000');
  });
});
