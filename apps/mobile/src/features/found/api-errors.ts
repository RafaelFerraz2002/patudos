import { COMMON_ERROR_CODES, FOUND_ERROR_CODES } from '@patudos/shared';
import { ApiClientError } from '@/api/client';
import {
  codeMessage,
  type DescribedError,
  fieldDetails,
  type Translate,
} from '@/features/alerts/api-errors';
import { type FoundFieldErrors, foundIssuesToErrors } from './form-mapping';

/** `POST /found-reports` failure → field errors (422 details, future date) and/or a message. */
export function describeFoundError(err: unknown, t: Translate): DescribedError<FoundFieldErrors> {
  if (!(err instanceof ApiClientError)) {
    return { fieldErrors: {}, message: t('found.form.errors.generic') };
  }
  if (err.code === COMMON_ERROR_CODES.VALIDATION_ERROR) {
    const fieldErrors = foundIssuesToErrors(fieldDetails(err.details));
    if (Object.keys(fieldErrors).length > 0) return { fieldErrors, message: null };
  }
  if (err.code === FOUND_ERROR_CODES.FOUND_AT_IN_FUTURE) {
    return {
      fieldErrors: { foundAt: { key: 'found.form.errors.FOUND_AT_IN_FUTURE' } },
      message: null,
    };
  }
  return { fieldErrors: {}, message: codeMessage(err, 'found.form', t) };
}
