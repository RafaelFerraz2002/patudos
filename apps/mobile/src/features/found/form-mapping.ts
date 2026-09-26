import {
  type Color,
  type CreateFoundReportBody,
  createFoundReportBodySchema,
  type Custody,
  FOUND_MAX_PHOTOS,
  FOUND_NOTE_MAX,
  type LatLng,
  type Sex,
  type Size,
  type Species,
} from '@patudos/shared';
import { type FieldMessage } from '@/features/alerts/form-mapping';

/** The API accepts 1–4 colours; the form refuses a fifth instead of dropping one silently. */
export const FOUND_MAX_COLORS = 4;

export interface FoundFormValues {
  species: Species | null;
  size: Size | null;
  colors: Color[];
  sex: Sex;
  custody: Custody;
  location: LatLng | null;
  /** ISO instant. */
  foundAt: string;
  note: string;
}

export type FoundField =
  'species' | 'size' | 'colors' | 'sex' | 'custody' | 'location' | 'foundAt' | 'note' | 'photoIds';
export type FoundFieldErrors = Partial<Record<FoundField, FieldMessage>>;

const FOUND_FIELDS: readonly FoundField[] = [
  'species',
  'size',
  'colors',
  'sex',
  'custody',
  'location',
  'foundAt',
  'note',
  'photoIds',
];

/** Found "now", the animal with the finder, sex unknown: the common case needs few taps. */
export function emptyFoundForm(now: Date = new Date()): FoundFormValues {
  return {
    species: null,
    size: null,
    colors: [],
    sex: 'UNKNOWN',
    custody: 'WITH_ME',
    location: null,
    foundAt: now.toISOString(),
    note: '',
  };
}

/** Adds or removes a colour; `null` when adding would exceed FOUND_MAX_COLORS. */
export function toggleFoundColor(colors: Color[], color: Color): Color[] | null {
  if (colors.includes(color)) return colors.filter((c) => c !== color);
  if (colors.length >= FOUND_MAX_COLORS) return null;
  return [...colors, color];
}

/** Pure transform to the `POST /found-reports` body (unvalidated). */
export function formToBody(values: FoundFormValues, photoIds: string[]): CreateFoundReportBody {
  const note = values.note.trim();
  return {
    species: values.species as Species,
    size: values.size as Size,
    colors: values.colors,
    sex: values.sex,
    custody: values.custody,
    note: note ? note : null,
    location: values.location as LatLng,
    foundAt: values.foundAt,
    photoIds,
  };
}

export function foundFieldMessage(field: FoundField): FieldMessage {
  if (field === 'note') return { key: 'found.form.errors.note', params: { max: FOUND_NOTE_MAX } };
  if (field === 'photoIds') {
    return { key: 'found.form.errors.photoIds', params: { max: FOUND_MAX_PHOTOS } };
  }
  return { key: `found.form.errors.${field}` };
}

/** zod issues (or API `details: [{ field }]`) → one message per found form field. */
export function foundIssuesToErrors(
  issues: { path?: unknown[]; field?: string }[],
): FoundFieldErrors {
  const errors: FoundFieldErrors = {};
  for (const issue of issues) {
    const raw = issue.field?.split('.')[0] ?? issue.path?.[0];
    if (typeof raw !== 'string' || !(FOUND_FIELDS as readonly string[]).includes(raw)) continue;
    const field = raw as FoundField;
    errors[field] ??= foundFieldMessage(field);
  }
  return errors;
}

export type FoundValidation =
  { ok: true; body: CreateFoundReportBody } | { ok: false; errors: FoundFieldErrors };

const isInFuture = (iso: string, now: Date) => new Date(iso).getTime() > now.getTime() + 60_000;

/** Form values + uploaded photo ids → validated body, or per-field messages. */
export function validateFoundForm(
  values: FoundFormValues,
  photoIds: string[],
  now: Date = new Date(),
): FoundValidation {
  const body = formToBody(values, photoIds);
  const parsed = createFoundReportBodySchema.safeParse(body);
  const errors = parsed.success ? {} : foundIssuesToErrors(parsed.error.issues);
  if (!errors.foundAt && values.foundAt && isInFuture(values.foundAt, now)) {
    errors.foundAt = { key: 'found.form.errors.FOUND_AT_IN_FUTURE' };
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body };
}
