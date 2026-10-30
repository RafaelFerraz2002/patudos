import { describe, expect, it } from 'vitest';
import {
  adminStatsSchema,
  resolveStatsRange,
  STATS_MAX_DAYS,
  STATS_MIN_DATE,
  STATS_PRESETS,
} from './admin-stats.js';

const TODAY = '2026-10-30';

describe('stats constants', () => {
  it('has the presets, the maximum range and the earliest date', () => {
    expect(STATS_PRESETS).toEqual([7, 30, 90]);
    expect(STATS_MAX_DAYS).toBe(366);
    expect(STATS_MIN_DATE).toBe('2020-01-01');
  });
});

describe('resolveStatsRange', () => {
  it('defaults to the last 30 days, today included', () => {
    expect(resolveStatsRange({}, TODAY)).toEqual({
      range: { from: '2026-10-01', to: TODAY, days: 30 },
    });
  });

  it('only from: up to today', () => {
    expect(resolveStatsRange({ from: '2026-10-24' }, TODAY)).toEqual({
      range: { from: '2026-10-24', to: TODAY, days: 7 },
    });
  });

  it('only from = tomorrow (a phone ahead of Lisbon): one day, like an explicit to', () => {
    const tomorrow = '2026-10-31';
    expect(resolveStatsRange({ from: tomorrow }, TODAY)).toEqual({
      range: { from: tomorrow, to: tomorrow, days: 1 },
    });
    expect(resolveStatsRange({ from: '2026-11-01' }, TODAY)).toEqual({
      issues: [{ field: 'from', constraint: 'order' }],
    });
  });

  it('only to: the 30 days ending there', () => {
    expect(resolveStatsRange({ to: '2024-07-31' }, TODAY)).toEqual({
      range: { from: '2024-07-02', to: '2024-07-31', days: 30 },
    });
  });

  it('from = to is one day', () => {
    expect(resolveStatsRange({ from: '2024-07-01', to: '2024-07-01' }, TODAY)).toEqual({
      range: { from: '2024-07-01', to: '2024-07-01', days: 1 },
    });
  });

  it('accepts 366 days and rejects 367', () => {
    expect(resolveStatsRange({ from: '2025-10-30', to: TODAY }, TODAY)).toEqual({
      range: { from: '2025-10-30', to: TODAY, days: 366 },
    });
    expect(resolveStatsRange({ from: '2025-10-29', to: TODAY }, TODAY)).toEqual({
      issues: [{ field: 'from', constraint: 'maxRange' }],
    });
  });

  it('rejects from after to', () => {
    expect(resolveStatsRange({ from: '2024-07-02', to: '2024-07-01' }, TODAY)).toEqual({
      issues: [{ field: 'from', constraint: 'order' }],
    });
  });

  it('tolerates tomorrow but not the day after', () => {
    expect(resolveStatsRange({ to: '2026-10-31' }, TODAY)).toEqual({
      range: { from: '2026-10-02', to: '2026-10-31', days: 30 },
    });
    expect(resolveStatsRange({ to: '2026-11-01' }, TODAY)).toEqual({
      issues: [{ field: 'to', constraint: 'max' }],
    });
  });

  it('rejects dates before 2020-01-01', () => {
    expect(resolveStatsRange({ from: '2019-12-31', to: '2020-01-10' }, TODAY)).toEqual({
      issues: [{ field: 'from', constraint: 'min' }],
    });
    expect(resolveStatsRange({ to: '2019-12-31' }, TODAY)).toEqual({
      issues: [{ field: 'to', constraint: 'min' }],
    });
  });

  it('clamps a defaulted from to 2020-01-01', () => {
    expect(resolveStatsRange({ to: '2020-01-10' }, TODAY)).toEqual({
      range: { from: '2020-01-01', to: '2020-01-10', days: 10 },
    });
  });

  it('rejects invalid dates and text with format', () => {
    expect(resolveStatsRange({ from: '2024-02-30', to: '2024-13-01' }, TODAY)).toEqual({
      issues: [
        { field: 'from', constraint: 'format' },
        { field: 'to', constraint: 'format' },
      ],
    });
    expect(resolveStatsRange({ from: 'ontem' }, TODAY)).toEqual({
      issues: [{ field: 'from', constraint: 'format' }],
    });
    expect(resolveStatsRange({ to: '2024-7-1' }, TODAY)).toEqual({
      issues: [{ field: 'to', constraint: 'format' }],
    });
  });

  it('treats empty strings as missing', () => {
    expect(resolveStatsRange({ from: '', to: '' }, TODAY)).toEqual({
      range: { from: '2026-10-01', to: TODAY, days: 30 },
    });
  });

  it('accepts 29/02 of a leap year', () => {
    expect(resolveStatsRange({ from: '2024-02-29', to: '2024-03-01' }, TODAY)).toEqual({
      range: { from: '2024-02-29', to: '2024-03-01', days: 2 },
    });
  });
});

describe('adminStatsSchema', () => {
  it('parses a full response with nullable derived numbers', () => {
    const body = {
      range: { from: '2024-07-01', to: '2024-07-31', days: 31, timeZone: 'Europe/Lisbon' },
      generatedAt: '2026-10-30T10:00:00.000Z',
      alerts: {
        created: 0,
        found: 0,
        cancelled: 0,
        stillActive: 0,
        foundRate: null,
        medianHoursToFound: null,
        foundInRange: 0,
        notifiedMedian: null,
      },
      sightings: { created: 0, perAlertMean: null, perAlertMedian: null },
      now: { activeAlerts: 2, activeAlertZones: 5 },
      users: { created: 1 },
      foundReports: { created: 0 },
      qrScans: { created: 0 },
    };
    expect(adminStatsSchema.parse(body)).toEqual(body);
  });
});
