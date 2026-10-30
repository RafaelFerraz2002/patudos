import {
  ALERT_DESCRIPTION_MAX,
  type CreateAlertBody,
  createAlertBodySchema,
  type CreateSightingBody,
  createSightingBodySchema,
  type LatLng,
  SIGHTING_NOTE_MAX,
  type SightingKind,
  sightingSeenAtError,
} from '@patudos/shared';

// ---------- "when" presets ----------

export const TIME_PRESETS = ['now', 'oneHourAgo', 'thisMorning', 'yesterday'] as const;
export type TimePreset = (typeof TIME_PRESETS)[number];

/** Hour (local time) that "this morning" stands for. */
export const MORNING_HOUR = 8;

/**
 * Preset chip → ISO instant, relative to `now` (local time for the calendar presets).
 * "This morning" is today at 08:00, or yesterday at 08:00 when it is not 08:00 yet.
 */
export function presetToIso(preset: TimePreset, now: Date): string {
  const date = new Date(now.getTime());
  switch (preset) {
    case 'now':
      break;
    case 'oneHourAgo':
      date.setTime(now.getTime() - 60 * 60 * 1000);
      break;
    case 'thisMorning':
      date.setHours(MORNING_HOUR, 0, 0, 0);
      if (date.getTime() > now.getTime()) date.setDate(date.getDate() - 1);
      break;
    case 'yesterday':
      // Calendar day, not 24 h, so a DST change keeps the same wall-clock time.
      date.setDate(date.getDate() - 1);
      break;
  }
  return date.toISOString();
}

// ---------- reward ----------

/**
 * "12,50" / "12.5" / "12 €" → cents (1250 / 1250 / 1200). Extra decimals are rounded half up
 * ("12,555" → 1256). Returns null for empty or anything that is not a plain amount.
 */
export function eurosToCents(text: string): number | null {
  const cleaned = text.replace(/[\s€]/g, '');
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(cleaned);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = (match[2] ?? '').padEnd(3, '0').slice(0, 3);
  // Integer arithmetic on the digits avoids 12.555 * 100 = 1255.4999….
  return whole * 100 + Math.round(Number(fraction) / 10);
}

/** Cents → "12,50" (locale formatted, no currency sign — the copy adds "€"). */
export function formatEuros(cents: number, locale: string): string {
  const value = cents / 100;
  const fractionDigits = cents % 100 === 0 ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value);
  } catch {
    return value.toFixed(fractionDigits);
  }
}

// ---------- validation ----------

/** An i18n key plus its interpolation params, translated by the screen. */
export interface FieldMessage {
  key: string;
  params?: Record<string, string | number>;
}

export type AlertField =
  'animalId' | 'lastSeenAt' | 'lastSeenLocation' | 'description' | 'rewardCents';
export type AlertFieldErrors = Partial<Record<AlertField, FieldMessage>>;

export interface AlertFormValues {
  animalId: string | null;
  lastSeenAt: string;
  location: LatLng | null;
  description: string;
  /** Euros as typed; '' = no reward. */
  reward: string;
}

const ALERT_FIELDS: readonly AlertField[] = [
  'animalId',
  'lastSeenAt',
  'lastSeenLocation',
  'description',
  'rewardCents',
];

export function alertFieldMessage(field: AlertField): FieldMessage {
  return field === 'description'
    ? { key: 'alerts.form.errors.description', params: { max: ALERT_DESCRIPTION_MAX } }
    : { key: `alerts.form.errors.${field}` };
}

/** zod issues (or API `details: [{ field }]`) → one message per alert form field. */
export function alertIssuesToErrors(
  issues: { path?: unknown[]; field?: string }[],
): AlertFieldErrors {
  const errors: AlertFieldErrors = {};
  for (const issue of issues) {
    const raw = issue.field?.split('.')[0] ?? issue.path?.[0];
    if (typeof raw !== 'string' || !(ALERT_FIELDS as readonly string[]).includes(raw)) continue;
    const field = raw as AlertField;
    errors[field] ??= alertFieldMessage(field);
  }
  return errors;
}

const isInFuture = (iso: string, now: Date) => new Date(iso).getTime() > now.getTime() + 60_000;

export type AlertValidation =
  { ok: true; body: CreateAlertBody } | { ok: false; errors: AlertFieldErrors };

/** Form values → validated `POST /alerts` body, or per-field messages. */
export function validateAlertForm(
  values: AlertFormValues,
  now: Date = new Date(),
): AlertValidation {
  const errors: AlertFieldErrors = {};
  const rewardText = values.reward.trim();
  const rewardCents = rewardText ? eurosToCents(rewardText) : null;
  if (rewardText && rewardCents === null) errors.rewardCents = alertFieldMessage('rewardCents');
  const description = values.description.trim();

  const body: CreateAlertBody = {
    animalId: values.animalId ?? '',
    lastSeenAt: values.lastSeenAt,
    lastSeenLocation: values.location ?? (undefined as unknown as LatLng),
    description: description ? description : null,
    rewardCents,
  };
  const parsed = createAlertBodySchema.safeParse(body);
  if (!parsed.success)
    Object.assign(errors, { ...alertIssuesToErrors(parsed.error.issues), ...errors });
  if (!errors.lastSeenAt && values.lastSeenAt && isInFuture(values.lastSeenAt, now)) {
    errors.lastSeenAt = { key: 'alerts.form.errors.LAST_SEEN_IN_FUTURE' };
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body };
}

export type SightingField = 'seenAt' | 'location' | 'note' | 'contactPhone';
export type SightingFieldErrors = Partial<Record<SightingField, FieldMessage>>;

export interface SightingFormValues {
  seenAt: string;
  location: LatLng | null;
  note: string;
  photoId: string | null;
  /** "Vi-o" (SEEN, the default) or "Está comigo" (HAVE_IT: private to the owner, with a phone). */
  kind?: SightingKind;
  /** Only sent with HAVE_IT; optional. */
  contactPhone?: string;
}

const SIGHTING_FIELDS: readonly SightingField[] = ['seenAt', 'location', 'note', 'contactPhone'];

export function sightingFieldMessage(field: SightingField): FieldMessage {
  return field === 'note'
    ? { key: 'sightings.form.errors.note', params: { max: SIGHTING_NOTE_MAX } }
    : { key: `sightings.form.errors.${field}` };
}

/** Why a `seenAt` is out of range (the API's `SEEN_AT_*` codes, same rule on both sides). */
export type SeenAtCode = 'SEEN_AT_IN_FUTURE' | 'SEEN_AT_BEFORE_LOSS';

export const isSeenAtCode = (code: unknown): code is SeenAtCode =>
  code === 'SEEN_AT_IN_FUTURE' || code === 'SEEN_AT_BEFORE_LOSS';

/** The date field's message for a `SEEN_AT_*` code — the same text client- and server-side. */
export function seenAtCodeMessage(code: SeenAtCode): FieldMessage {
  return { key: `sightings.form.errors.${code}` };
}

export function sightingIssuesToErrors(
  issues: { path?: unknown[]; field?: string; message?: string }[],
): SightingFieldErrors {
  const errors: SightingFieldErrors = {};
  for (const issue of issues) {
    const raw = issue.field?.split('.')[0] ?? issue.path?.[0];
    if (typeof raw !== 'string' || !(SIGHTING_FIELDS as readonly string[]).includes(raw)) continue;
    const field = raw as SightingField;
    errors[field] ??=
      field === 'seenAt' && isSeenAtCode(issue.message)
        ? seenAtCodeMessage(issue.message)
        : sightingFieldMessage(field);
  }
  return errors;
}

export type SightingValidation =
  { ok: true; body: CreateSightingBody } | { ok: false; errors: SightingFieldErrors };

/**
 * Form values → validated `POST /alerts/:id/sightings` body, or per-field messages. `seenAt`
 * follows the API's rule (`sightingSeenAtError`): at most 5 min ahead of `now` and not over
 * 7 days before the alert's `lastSeenAt` — checked here so a sighting saved offline does not
 * fail later in the outbox.
 */
export function validateSightingForm(
  values: SightingFormValues,
  now: Date = new Date(),
  lastSeenAt: string | null = null,
): SightingValidation {
  const note = values.note.trim();
  const haveIt = values.kind === 'HAVE_IT';
  const phone = haveIt ? (values.contactPhone?.trim() ?? '') : '';
  const body: CreateSightingBody = {
    seenAt: values.seenAt,
    location: values.location ?? (undefined as unknown as LatLng),
    note: note ? note : null,
    ...(values.photoId ? { photoId: values.photoId } : {}),
    ...(haveIt ? { kind: 'HAVE_IT' as const } : {}),
    ...(phone ? { contactPhone: phone } : {}),
  };
  const parsed = createSightingBodySchema.safeParse(body);
  const errors = parsed.success ? {} : sightingIssuesToErrors(parsed.error.issues);
  if (!errors.seenAt && values.seenAt) {
    const dateError = sightingSeenAtError(values.seenAt, lastSeenAt, now.getTime());
    if (dateError) errors.seenAt = seenAtCodeMessage(dateError);
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body };
}
