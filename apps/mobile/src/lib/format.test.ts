import { formatKm } from './format';

describe('formatKm', () => {
  it('uses the locale decimal separator with at most one decimal', () => {
    expect(formatKm(1.24, 'pt-PT')).toBe('1,2');
    expect(formatKm(1.25, 'en')).toBe('1.3');
    expect(formatKm(3, 'pt-PT')).toBe('3');
  });

  it('never goes below zero', () => {
    expect(formatKm(-0.04, 'pt-PT')).toBe('0');
    expect(formatKm(-2, 'en')).toBe('0');
  });

  it('falls back to a plain number for an invalid locale', () => {
    expect(formatKm(2.5, 'not a locale!')).toBe('2.5');
  });
});
