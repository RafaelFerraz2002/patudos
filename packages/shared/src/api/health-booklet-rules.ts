import { type HealthEntryType } from '../enums.js';
import {
  HEALTH_EARLY_REMINDER_DAYS,
  HEALTH_MIN_DATE,
  HEALTH_NEXT_DUE_MAX_YEARS,
  HEALTH_NOTES_MAX,
  HEALTH_REMINDER_CATCHUP_DAYS,
  HEALTH_SERIES_BY_TYPE_ONLY,
  HEALTH_SOON_DAYS,
  HEALTH_TITLE_MAX,
  HEALTH_WEIGHT_KG,
  type HealthReminderMilestone,
  type HealthReminderPayload,
} from './health-booklet.js';

/**
 * Pure rules of the health booklet, shared by the API (validation, reminders) and the app
 * (form, labels). Calendar dates travel as `YYYY-MM-DD` strings; arithmetic is done on UTC
 * midnights so no time zone is ever involved.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function isoToUtcMs(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (!m) return Number.NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const utcMsToIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, '0');

/** A real calendar day in `YYYY-MM-DD` form (no 2026-02-30). */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const ms = isoToUtcMs(value);
  return Number.isFinite(ms) && utcMsToIso(ms) === value;
}

export function addDaysIso(iso: string, days: number): string {
  return utcMsToIso(isoToUtcMs(iso) + days * DAY_MS);
}

/** Whole days from `a` to `b` (`b − a`; negative when `b` is earlier). */
export function daysBetweenIso(a: string, b: string): number {
  return Math.round((isoToUtcMs(b) - isoToUtcMs(a)) / DAY_MS);
}

/** `iso` plus `years` calendar years (29/02 + 1 year → 01/03). */
function addYearsIso(iso: string, years: number): string {
  const m = ISO_DATE.exec(iso)!;
  return utcMsToIso(Date.UTC(Number(m[1]) + years, Number(m[2]) - 1, Number(m[3])));
}

const lisbonFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Lisbon',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's calendar day in Lisbon (API and seed only: Hermes does not guarantee `timeZone`). */
export function lisbonTodayIso(now: Date): string {
  const parts = Object.fromEntries(lisbonFormat.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Today's calendar day in the device's own time zone (the app). */
export function localTodayIso(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const SERIES_BY_TYPE_ONLY: readonly HealthEntryType[] = HEALTH_SERIES_BY_TYPE_ONLY;

/**
 * The series an entry belongs to within (animal, type): the normalised title (lower case, no
 * accents, single spaces) for vaccines, visits, medication and external deworming (one series per
 * product, #47); '' for internal deworming and weight, which have one series per type. Only the
 * latest entry of a series can be pending. The migration external_deworming_series mirrors it in SQL.
 */
export function healthSeriesKey(type: HealthEntryType, title: string | null | undefined): string {
  if (SERIES_BY_TYPE_ONLY.includes(type)) return '';
  return (title ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export type HealthEntryField = 'date' | 'title' | 'weightKg' | 'notes' | 'nextDueAt';
export type HealthEntryConstraint =
  | 'required'
  | 'mustBeEmpty'
  | 'range'
  | 'decimals'
  | 'afterDate'
  | 'notFuture'
  | 'tooFar'
  | 'maxLength';
export interface HealthEntryIssue {
  field: HealthEntryField;
  constraint: HealthEntryConstraint;
}
export interface HealthEntryInput {
  type: HealthEntryType;
  date: string;
  title?: string | null;
  weightKg?: number | null;
  notes?: string | null;
  nextDueAt?: string | null;
}

const blank = (s: string | null | undefined) => (s ?? '').trim() === '';
const hasValue = <T>(v: T | null | undefined): v is T => v !== null && v !== undefined;

/**
 * Every rule of an entry (the full, merged entry on PATCH), in one place for the API and the
 * app form. `todayIso` is Lisbon's day on the server and the device's day in the app; one day
 * of tolerance absorbs the difference near midnight.
 */
export function healthEntryIssues(entry: HealthEntryInput, todayIso: string): HealthEntryIssue[] {
  const issues: HealthEntryIssue[] = [];
  const add = (field: HealthEntryField, constraint: HealthEntryConstraint) =>
    issues.push({ field, constraint });
  const dateOk = isValidIsoDate(entry.date);

  if (!dateOk) add('date', 'required');
  else if (entry.date < HEALTH_MIN_DATE) add('date', 'range');
  else if (entry.date > addDaysIso(todayIso, 1)) add('date', 'notFuture');

  if (entry.type === 'WEIGHT') {
    const w = entry.weightKg;
    if (!hasValue(w) || !Number.isFinite(w)) add('weightKg', 'required');
    else if (w < HEALTH_WEIGHT_KG.min || w > HEALTH_WEIGHT_KG.max) add('weightKg', 'range');
    else if (Math.abs(w * 100 - Math.round(w * 100)) > 1e-6) add('weightKg', 'decimals');
    if (!blank(entry.title)) add('title', 'mustBeEmpty');
    if (hasValue(entry.nextDueAt)) add('nextDueAt', 'mustBeEmpty');
  } else {
    if (blank(entry.title)) add('title', 'required');
    else if (entry.title!.trim().length > HEALTH_TITLE_MAX) add('title', 'maxLength');
    if (hasValue(entry.weightKg)) add('weightKg', 'mustBeEmpty');
    if (hasValue(entry.nextDueAt)) {
      if (!isValidIsoDate(entry.nextDueAt)) add('nextDueAt', 'required');
      else if (dateOk && entry.nextDueAt <= entry.date) add('nextDueAt', 'afterDate');
      else if (dateOk && entry.nextDueAt > addYearsIso(entry.date, HEALTH_NEXT_DUE_MAX_YEARS))
        add('nextDueAt', 'tooFar');
    }
  }

  if ((entry.notes ?? '').length > HEALTH_NOTES_MAX) add('notes', 'maxLength');
  return issues;
}

/**
 * Reminder milestones of a pending entry that fall on `todayIso` or the day before (the catch-up
 * for a missed run): EARLY = nextDueAt − 7, DUE = nextDueAt. The repository's SQL applies the
 * same rule (plus the "already sent" marks); a unit test keeps the two in step.
 */
export function reminderMilestones(nextDueAt: string, todayIso: string): HealthReminderMilestone[] {
  const inWindow = (milestoneDay: string) => {
    const late = daysBetweenIso(milestoneDay, todayIso);
    return late >= 0 && late <= HEALTH_REMINDER_CATCHUP_DAYS;
  };
  const out: HealthReminderMilestone[] = [];
  if (inWindow(addDaysIso(nextDueAt, -HEALTH_EARLY_REMINDER_DAYS))) out.push('EARLY');
  if (inWindow(nextDueAt)) out.push('DUE');
  return out;
}

export type HealthDueStatus = 'OVERDUE' | 'TODAY' | 'SOON' | 'LATER';

export function dueStatus(nextDueAt: string, todayIso: string): HealthDueStatus {
  const days = daysBetweenIso(todayIso, nextDueAt);
  if (days < 0) return 'OVERDUE';
  if (days === 0) return 'TODAY';
  return days <= HEALTH_SOON_DAYS ? 'SOON' : 'LATER';
}

export interface RelativeDayLabel {
  key: 'today' | 'tomorrow' | 'yesterday' | 'onDate';
  /** `dd/MM`, for `onDate`. */
  date: string;
}

/** No plurals on purpose: the API's `interpolate` does not know them. */
export function relativeDayLabel(dueOn: string, todayIso: string): RelativeDayLabel {
  const days = daysBetweenIso(todayIso, dueOn);
  const date = `${dueOn.slice(8, 10)}/${dueOn.slice(5, 7)}`;
  const key = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : 'onDate';
  return { key, date };
}

/** "a", "a e b", "a, b e c". */
export function joinHumanList(parts: readonly string[], andWord: string): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} ${andWord} ${parts[parts.length - 1]}`;
}

/** i18next-like translate function: dotted key + `{{param}}` values. */
export type Translate = (key: string, params?: Record<string, unknown>) => string;

const capitalise = (s: string) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/**
 * Title and body of a HEALTH_REMINDER, built from the payload's dates when shown (push: Lisbon's
 * today; inbox: the phone's today), so an old inbox row never says "hoje". Items are grouped by
 * (milestone, day) in payload order — DUE first: "Vacina (Raiva) e desparasitação interna
 * (Milbemax) — hoje; a seguir: medicação (X) — dia 13/11; e mais 2".
 */
export function healthReminderText(
  payload: HealthReminderPayload,
  todayIso: string,
  t: Translate,
): { title: string; body: string } {
  const groups: { milestone: HealthReminderMilestone; dueOn: string; labels: string[] }[] = [];
  for (const item of payload.items) {
    const label = t(`health.itemLabel.${item.type}`, { title: item.title });
    const last = groups[groups.length - 1];
    if (last && last.milestone === item.milestone && last.dueOn === item.dueOn) {
      last.labels.push(label);
    } else {
      groups.push({ milestone: item.milestone, dueOn: item.dueOn, labels: [label] });
    }
  }
  const and = t('health.reminder.and');
  const parts = groups.map((g) => {
    const day = relativeDayLabel(g.dueOn, todayIso);
    const params = {
      list: joinHumanList(g.labels, and),
      day: t(`health.day.${day.key}`, { date: day.date }),
    };
    return t(
      g.milestone === 'DUE' ? 'health.reminder.bodyDue' : 'health.reminder.bodySoon',
      params,
    );
  });
  if (payload.moreCount > 0) parts.push(t('health.reminder.more', { count: payload.moreCount }));
  return {
    title: t('health.reminder.title', { animalName: payload.animalName }),
    body: capitalise(parts.join('; ')),
  };
}

const WEIGHT_INPUT = /^\d{1,3}([.,]\d{1,2})?$/;

/** "12,4" or "12.4" → 12.4; anything else (thousands separators, 3 decimals, text) → null. */
export function parseWeightInput(input: string): number | null {
  const s = input.trim();
  if (!WEIGHT_INPUT.test(s)) return null;
  return Number(s.replace(',', '.'));
}
