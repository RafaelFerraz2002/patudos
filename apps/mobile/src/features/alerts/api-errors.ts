import { ALERT_ERROR_CODES, COMMON_ERROR_CODES } from '@patudos/shared';
import { ApiClientError } from '@/api/client';
import {
  type AlertFieldErrors,
  alertIssuesToErrors,
  isSeenAtCode,
  seenAtCodeMessage,
  type SightingFieldErrors,
  sightingIssuesToErrors,
} from './form-mapping';

export type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface DescribedError<E> {
  fieldErrors: E;
  /** Translated message for errors that do not map to a field. */
  message: string | null;
}

/** `details: [{ field, constraints }]` of a 422, keeping only well-formed entries. */
export const fieldDetails = (details: unknown) =>
  Array.isArray(details)
    ? details.filter(
        (d): d is { field: string } =>
          typeof d === 'object' &&
          d !== null &&
          typeof (d as { field?: unknown }).field === 'string',
      )
    : [];

/** `<scope>.errors.<CODE>`, then the shared `errors.<CODE>`, then the form's generic message. */
export function codeMessage(err: ApiClientError, scope: string, t: Translate): string {
  const generic = t(`${scope}.errors.generic`);
  return t(`${scope}.errors.${err.code}`, {
    defaultValue: t(`errors.${err.code}`, { defaultValue: generic }),
  });
}

/** `POST /alerts` failure → field errors (422 details, future date) and/or a message. */
export function describeAlertError(err: unknown, t: Translate): DescribedError<AlertFieldErrors> {
  if (!(err instanceof ApiClientError)) {
    return { fieldErrors: {}, message: t('alerts.form.errors.generic') };
  }
  if (err.code === COMMON_ERROR_CODES.VALIDATION_ERROR) {
    const fieldErrors = alertIssuesToErrors(fieldDetails(err.details));
    if (Object.keys(fieldErrors).length > 0) return { fieldErrors, message: null };
  }
  if (err.code === ALERT_ERROR_CODES.LAST_SEEN_IN_FUTURE) {
    return {
      fieldErrors: { lastSeenAt: { key: 'alerts.form.errors.LAST_SEEN_IN_FUTURE' } },
      message: null,
    };
  }
  return { fieldErrors: {}, message: codeMessage(err, 'alerts.form', t) };
}

/**
 * `POST /alerts/:id/sightings` failure → field errors and/or a message. `SEEN_AT_IN_FUTURE` /
 * `SEEN_AT_BEFORE_LOSS` go under the date field, with the text the form's own check shows.
 */
export function describeSightingError(
  err: unknown,
  t: Translate,
): DescribedError<SightingFieldErrors> {
  if (!(err instanceof ApiClientError)) {
    return { fieldErrors: {}, message: t('sightings.form.errors.generic') };
  }
  if (err.code === COMMON_ERROR_CODES.VALIDATION_ERROR) {
    const fieldErrors = sightingIssuesToErrors(fieldDetails(err.details));
    if (Object.keys(fieldErrors).length > 0) return { fieldErrors, message: null };
  }
  if (isSeenAtCode(err.code)) {
    return { fieldErrors: { seenAt: seenAtCodeMessage(err.code) }, message: null };
  }
  return { fieldErrors: {}, message: codeMessage(err, 'sightings.form', t) };
}
