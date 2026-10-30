import { z } from 'zod';
import { addDaysIso, daysBetweenIso, isValidIsoDate } from './health-booklet-rules.js';
import { isoDateSchema } from './health-booklet.js';

/**
 * Admin statistics (`GET /admin/stats`, item 5): counts of the current database state only —
 * never per-user rows, never a third-party analytics SDK (decisions 192–198).
 */

/** Range shortcuts of the app screen (days, today included). */
export const STATS_PRESETS = [7, 30, 90] as const;
export type StatsPreset = (typeof STATS_PRESETS)[number];
export const STATS_DEFAULT_DAYS = 30;
export const STATS_MAX_DAYS = 366;
export const STATS_MIN_DATE = '2020-01-01';
export const STATS_TIME_ZONE = 'Europe/Lisbon' as const;

export interface StatsRangeInput {
  from?: string | null;
  to?: string | null;
}
export interface StatsRange {
  from: string;
  to: string;
  days: number;
}
export type StatsRangeField = 'from' | 'to';
export type StatsRangeConstraint = 'format' | 'min' | 'max' | 'order' | 'maxRange';
export interface StatsRangeIssue {
  field: StatsRangeField;
  constraint: StatsRangeConstraint;
}
export type StatsRangeResult = { range: StatsRange } | { issues: StatsRangeIssue[] };

const present = (v: string | null | undefined): v is string => typeof v === 'string' && v !== '';
const maxIso = (a: string, b: string) => (a > b ? a : b);

/**
 * Inclusive calendar days in Lisbon (decision 193). No `from`/`to` → the 30 days ending today;
 * only `from` → up to today (up to `from` when it is tomorrow, the same tolerance as `to`);
 * only `to` → the 30 days ending there (never before 2020-01-01).
 * `todayIso` is Lisbon's day on the server; `to` may be tomorrow (an admin outside Portugal
 * near midnight), like the health booklet.
 */
export function resolveStatsRange(input: StatsRangeInput, todayIso: string): StatsRangeResult {
  const issues: StatsRangeIssue[] = [];
  const hasFrom = present(input.from);
  const hasTo = present(input.to);
  if (hasFrom && !isValidIsoDate(input.from)) issues.push({ field: 'from', constraint: 'format' });
  if (hasTo && !isValidIsoDate(input.to)) issues.push({ field: 'to', constraint: 'format' });
  if (issues.length) return { issues };

  const tomorrow = addDaysIso(todayIso, 1);
  const to = hasTo ? input.to! : hasFrom && input.from === tomorrow ? tomorrow : todayIso;
  const from = hasFrom
    ? input.from!
    : maxIso(addDaysIso(to, -(STATS_DEFAULT_DAYS - 1)), STATS_MIN_DATE);

  if (hasFrom && from < STATS_MIN_DATE) issues.push({ field: 'from', constraint: 'min' });
  if (to < STATS_MIN_DATE) issues.push({ field: 'to', constraint: 'min' });
  if (to > tomorrow) issues.push({ field: 'to', constraint: 'max' });
  if (issues.length) return { issues };

  const days = daysBetweenIso(from, to) + 1;
  if (days < 1) return { issues: [{ field: 'from', constraint: 'order' }] };
  if (days > STATS_MAX_DAYS) return { issues: [{ field: 'from', constraint: 'maxRange' }] };
  return { range: { from, to, days } };
}

export const adminStatsSchema = z.object({
  range: z.object({
    from: isoDateSchema,
    to: isoDateSchema,
    days: z.number().int(),
    // An enum, not a literal: the OpenAPI contract test compares enum values.
    timeZone: z.enum([STATS_TIME_ZONE]),
  }),
  generatedAt: z.iso.datetime(),
  /** The cohort: alerts created in the range, in their current state. */
  alerts: z.object({
    created: z.number().int(),
    found: z.number().int(),
    cancelled: z.number().int(),
    stillActive: z.number().int(),
    /** found / created, 0–1 with 3 decimals; null without alerts. */
    foundRate: z.number().nullable(),
    /** Median hours from creation to FOUND (1 decimal) over the cohort's FOUND alerts. */
    medianHoursToFound: z.number().nullable(),
    /** FOUND alerts resolved in the range, whenever they were created. */
    foundInRange: z.number().int(),
    /** Median people notified per cohort alert (ignores alerts whose push has not run). */
    notifiedMedian: z.number().nullable(),
  }),
  sightings: z.object({
    /** Sightings (SEEN and HAVE_IT) created in the range. */
    created: z.number().int(),
    /** Sightings per cohort alert so far, zeros included (mean with 1 decimal, median). */
    perAlertMean: z.number().nullable(),
    perAlertMedian: z.number().nullable(),
  }),
  now: z.object({ activeAlerts: z.number().int(), activeAlertZones: z.number().int() }),
  users: z.object({ created: z.number().int() }),
  foundReports: z.object({ created: z.number().int() }),
  qrScans: z.object({ created: z.number().int() }),
});
export type AdminStats = z.infer<typeof adminStatsSchema>;
