import { formatCount, formatDecimal, formatDuration, formatRate } from './stats-format';

// Intl groups thousands in pt-PT with a (narrow) no-break space; compare with plain spaces.
const plain = (s: string | null) => s?.replace(/[  ]/g, ' ') ?? null;

describe('formatCount', () => {
  it('groups thousands in the locale', () => {
    expect(plain(formatCount(12, 'pt-PT'))).toBe('12');
    expect(plain(formatCount(12345, 'pt-PT'))).toBe('12 345');
    expect(formatCount(12345, 'en')).toBe('12,345');
    expect(formatCount(0, 'pt-PT')).toBe('0');
  });
});

describe('formatRate', () => {
  it('is a whole percentage (CLDR pt-PT: "60%", no space)', () => {
    expect(formatRate(0.6, 'pt-PT')).toBe('60%');
    expect(formatRate(0.083, 'pt-PT')).toBe('8%');
    expect(formatRate(1, 'en')).toBe('100%');
  });

  it('null (no alerts) stays null', () => {
    expect(formatRate(null, 'pt-PT')).toBeNull();
  });
});

describe('formatDecimal', () => {
  it('keeps at most one decimal with the locale separator', () => {
    expect(formatDecimal(1.2, 'pt-PT')).toBe('1,2');
    expect(formatDecimal(5.5, 'en')).toBe('5.5');
    expect(formatDecimal(3, 'pt-PT')).toBe('3');
    expect(formatDecimal(null, 'pt-PT')).toBeNull();
  });
});

describe('formatDuration', () => {
  it('hours with one decimal up to 48 h', () => {
    expect(formatDuration(12, 'pt-PT')).toEqual({ unit: 'hours', value: '12' });
    expect(formatDuration(18.5, 'pt-PT')).toEqual({ unit: 'hours', value: '18,5' });
    expect(formatDuration(48, 'pt-PT')).toEqual({ unit: 'hours', value: '48' });
    expect(formatDuration(0.25, 'en')).toEqual({ unit: 'hours', value: '0.3' });
  });

  it('days with one decimal after 48 h', () => {
    expect(formatDuration(50, 'pt-PT')).toEqual({ unit: 'days', value: '2,1' });
    expect(formatDuration(76.8, 'pt-PT')).toEqual({ unit: 'days', value: '3,2' });
    expect(formatDuration(240, 'en')).toEqual({ unit: 'days', value: '10' });
  });

  it('null (nothing found) stays null', () => {
    expect(formatDuration(null, 'pt-PT')).toBeNull();
  });
});
