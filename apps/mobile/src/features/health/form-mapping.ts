import {
  addDaysIso,
  type CreateHealthEntryBody,
  daysBetweenIso,
  type HealthEntry,
  type HealthEntryConstraint,
  type HealthEntryField,
  healthEntryIssues,
  type HealthEntryType,
  parseWeightInput,
  type UpdateHealthEntryBody,
} from '@patudos/shared';

/**
 * Health entry form ↔ request body (pure). Calendar dates stay `YYYY-MM-DD` strings throughout
 * (never `new Date('YYYY-MM-DD')`, which is UTC and goes back a day west of Greenwich). The rules
 * are the shared `healthEntryIssues`, the same the API applies to the merged entry.
 */

export interface FieldMessage {
  key: string;
  params?: Record<string, string | number>;
}

/** "Próxima data" choice: a preset from the form's date, a picked day, or none. */
export type NextDueMode = 'none' | 'oneMonth' | 'threeMonths' | 'oneYear' | 'other';
export const NEXT_DUE_PRESETS = { oneMonth: 1, threeMonths: 3, oneYear: 12 } as const;
type PresetMode = keyof typeof NEXT_DUE_PRESETS;
const PRESET_MODES = Object.keys(NEXT_DUE_PRESETS) as PresetMode[];

export interface HealthFormValues {
  type: HealthEntryType;
  date: string;
  title: string;
  /** As typed ("4,35"); parsed with `parseWeightInput`. */
  weight: string;
  notes: string;
  nextDueMode: NextDueMode;
  /** The day picked with "Outra data" (only read when `nextDueMode` is `other`). */
  nextDueOther: string | null;
}

export type HealthFormField = HealthEntryField;
export type HealthFieldErrors = Partial<Record<HealthFormField, FieldMessage>>;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, '0');

/** `iso` plus `months` calendar months, clamped to the last day of a shorter month. */
export function addMonthsIso(iso: string, months: number): string {
  const m = ISO.exec(iso);
  if (!m) return iso;
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(Number(m[3]), lastDay))}`;
}

export function emptyHealthForm(today: string): HealthFormValues {
  return {
    type: 'VACCINE',
    date: today,
    title: '',
    weight: '',
    notes: '',
    nextDueMode: 'none',
    nextDueOther: null,
  };
}

/** The `nextDueAt` the form describes (always null for a weight). */
export function nextDueFor(values: HealthFormValues): string | null {
  if (values.type === 'WEIGHT') return null;
  if (values.nextDueMode === 'none') return null;
  if (values.nextDueMode === 'other') return values.nextDueOther;
  return addMonthsIso(values.date, NEXT_DUE_PRESETS[values.nextDueMode]);
}

/** The preset that turns `date` into `nextDueAt`, if any. */
function presetFor(date: string, nextDueAt: string): PresetMode | null {
  return (
    PRESET_MODES.find((mode) => addMonthsIso(date, NEXT_DUE_PRESETS[mode]) === nextDueAt) ?? null
  );
}

type MessageCode = HealthEntryConstraint | 'weightFormat' | 'weightRange' | 'dateRange';

/** A field's message: "range" says which range for the weight and the date. */
function messageFor(constraint: HealthEntryConstraint | 'weightFormat', field?: HealthFormField) {
  let code: MessageCode = constraint;
  if (constraint === 'range' && field === 'weightKg') code = 'weightRange';
  if (constraint === 'range' && field === 'date') code = 'dateRange';
  return { key: `health.form.errors.${code}` } satisfies FieldMessage;
}

const FIELDS: readonly HealthFormField[] = ['date', 'title', 'weightKg', 'notes', 'nextDueAt'];
const CONSTRAINTS: readonly HealthEntryConstraint[] = [
  'required',
  'mustBeEmpty',
  'range',
  'decimals',
  'afterDate',
  'notFuture',
  'tooFar',
  'maxLength',
];

/** 12,345 kg: a number with too many decimals (otherwise an unreadable value). */
const TOO_MANY_DECIMALS = /^\d+[.,]\d{3,}$/;

export type HealthFormResult =
  { ok: true; body: CreateHealthEntryBody } | { ok: false; errors: HealthFieldErrors };

/** Builds the request body and checks it with the shared rules (`today` = the phone's day). */
export function validateHealthForm(values: HealthFormValues, today: string): HealthFormResult {
  const isWeight = values.type === 'WEIGHT';
  const weightText = values.weight.trim();
  const weightKg = isWeight && weightText ? parseWeightInput(weightText) : null;
  const notes = values.notes.trim();
  const title = values.title.trim();
  const body: CreateHealthEntryBody = {
    type: values.type,
    date: values.date,
    title: isWeight ? null : title || null,
    weightKg,
    notes: notes || null,
    nextDueAt: nextDueFor(values),
  };

  const errors: HealthFieldErrors = {};
  if (isWeight && weightText && weightKg === null) {
    errors.weightKg = messageFor(TOO_MANY_DECIMALS.test(weightText) ? 'decimals' : 'weightFormat');
  }
  if (!isWeight && values.nextDueMode === 'other' && !values.nextDueOther) {
    errors.nextDueAt = messageFor('required');
  }
  for (const issue of healthEntryIssues(body, today)) {
    errors[issue.field] ??= messageFor(issue.constraint, issue.field);
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, body };
}

/** `PATCH` body: the type never changes (R4). */
export function toUpdateBody(body: CreateHealthEntryBody): UpdateHealthEntryBody {
  const { type: _type, ...rest } = body;
  return rest;
}

function nextDueValues(date: string, nextDueAt: string | null) {
  if (!nextDueAt) return { nextDueMode: 'none' as const, nextDueOther: null };
  const preset = presetFor(date, nextDueAt);
  return preset
    ? { nextDueMode: preset, nextDueOther: null }
    : { nextDueMode: 'other' as const, nextDueOther: nextDueAt };
}

/** Edit form of an existing entry. */
export function entryToForm(entry: HealthEntry, decimalSeparator = ','): HealthFormValues {
  return {
    type: entry.type,
    date: entry.date,
    title: entry.title ?? '',
    weight: entry.weightKg === null ? '' : String(entry.weightKg).replace('.', decimalSeparator),
    notes: entry.notes ?? '',
    ...nextDueValues(entry.date, entry.nextDueAt),
  };
}

/**
 * "Registar como feito" (R3): the same type and title, done today, and the next one after the
 * same interval as before (a preset when it was one, otherwise the same number of days).
 */
export function prefillFromEntry(entry: HealthEntry, today: string): HealthFormValues {
  const base = { ...emptyHealthForm(today), type: entry.type, title: entry.title ?? '' };
  if (!entry.nextDueAt) return base;
  const preset = presetFor(entry.date, entry.nextDueAt);
  if (preset) return { ...base, nextDueMode: preset };
  return {
    ...base,
    nextDueMode: 'other',
    nextDueOther: addDaysIso(today, daysBetweenIso(entry.date, entry.nextDueAt)),
  };
}

/** `details: [{ field, constraints }]` of a booklet 422 → form messages. */
export function apiDetailsToErrors(details: unknown): HealthFieldErrors {
  if (!Array.isArray(details)) return {};
  const errors: HealthFieldErrors = {};
  for (const d of details as unknown[]) {
    if (typeof d !== 'object' || d === null) continue;
    const { field, constraints } = d as { field?: unknown; constraints?: unknown };
    if (typeof field !== 'string' || !(FIELDS as readonly string[]).includes(field)) continue;
    const codes = Array.isArray(constraints) ? constraints : [];
    const known = codes.find((c): c is HealthEntryConstraint =>
      (CONSTRAINTS as readonly unknown[]).includes(c),
    );
    errors[field as HealthFormField] ??= messageFor(known ?? 'required', field as HealthFormField);
  }
  return errors;
}
