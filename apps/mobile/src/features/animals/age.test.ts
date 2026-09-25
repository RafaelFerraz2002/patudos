import { computeAge } from './age';

const NOW = new Date('2026-09-25T12:00:00Z');

describe('computeAge', () => {
  it('returns null when unknown', () => {
    expect(computeAge(null, null, NOW)).toBeNull();
    expect(computeAge('2020-01-01', null, NOW)).toBeNull();
    expect(computeAge('garbage', 'YEAR', NOW)).toBeNull();
  });

  it('counts whole years from MONTH precision', () => {
    expect(computeAge('2023-03-01', 'MONTH', NOW)).toEqual({ unit: 'years', count: 3 });
    // 11 months and change → still months
    expect(computeAge('2025-10-01', 'MONTH', NOW)).toEqual({ unit: 'months', count: 11 });
    expect(computeAge('2025-09-01', 'MONTH', NOW)).toEqual({ unit: 'years', count: 1 });
  });

  it('assumes mid-year for YEAR precision', () => {
    expect(computeAge('2023-01-01', 'YEAR', NOW)).toEqual({ unit: 'years', count: 3 });
    expect(computeAge('2026-01-01', 'YEAR', NOW)).toEqual({ unit: 'months', count: 3 });
  });

  it('never reports less than one month and rejects future dates', () => {
    expect(computeAge('2026-09-01', 'MONTH', NOW)).toEqual({ unit: 'months', count: 1 });
    expect(computeAge('2026-11-01', 'MONTH', NOW)).toBeNull();
  });

  it('is exact for DAY precision', () => {
    expect(computeAge('2025-09-26', 'DAY', NOW)).toEqual({ unit: 'months', count: 11 });
    expect(computeAge('2025-09-25', 'DAY', NOW)).toEqual({ unit: 'years', count: 1 });
  });
});
