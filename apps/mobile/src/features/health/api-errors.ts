import { COMMON_ERROR_CODES, HEALTH_ERROR_CODES } from '@patudos/shared';
import { ApiClientError } from '@/api/client';
import { apiDetailsToErrors, type HealthFieldErrors } from './form-mapping';
import { type Translate } from './labels';

export interface DescribedHealthError {
  fieldErrors: HealthFieldErrors;
  /** Translated message for what does not belong to a field. */
  message: string | null;
}

/**
 * A failed save or delete → field errors (422 details, same codes as the local check) and/or a
 * message. Offline is said plainly and the form keeps its values (R15: no offline queue here).
 */
export function describeHealthError(
  err: unknown,
  t: Translate,
  fallbackKey = 'health.form.saveError',
): DescribedHealthError {
  if (!(err instanceof ApiClientError)) return { fieldErrors: {}, message: t(fallbackKey) };
  if (err.code === COMMON_ERROR_CODES.NETWORK_ERROR) {
    return { fieldErrors: {}, message: t('health.form.offline') };
  }
  if (err.code === COMMON_ERROR_CODES.VALIDATION_ERROR) {
    const fieldErrors = apiDetailsToErrors(err.details);
    if (Object.keys(fieldErrors).length > 0) return { fieldErrors, message: null };
  }
  return {
    fieldErrors: {},
    message: t(`errors.${err.code}`, { defaultValue: t(fallbackKey) }),
  };
}

export const isEntryGone = (err: unknown) =>
  err instanceof ApiClientError &&
  (err.code === HEALTH_ERROR_CODES.HEALTH_ENTRY_NOT_FOUND || err.code === 'ANIMAL_NOT_FOUND');
