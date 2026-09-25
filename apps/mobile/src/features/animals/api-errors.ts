import { COMMON_ERROR_CODES } from '@patudos/shared';
import { ApiClientError } from '@/api/client';
import { type FieldErrors, issuesToFieldErrors } from './form-mapping';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface DescribedError {
  fieldErrors: FieldErrors;
  /** Translated message for errors that do not map to a field. */
  message: string | null;
}

/** Turns a save failure into field errors (422 details) and/or a translated message. */
export function describeSaveError(err: unknown, t: Translate): DescribedError {
  const generic = t('animals.form.errors.generic');
  if (!(err instanceof ApiClientError)) return { fieldErrors: {}, message: generic };

  if (err.code === COMMON_ERROR_CODES.VALIDATION_ERROR && Array.isArray(err.details)) {
    const fieldErrors = issuesToFieldErrors(
      err.details.filter(
        (d): d is { field: string } => typeof d === 'object' && d !== null && 'field' in d,
      ),
    );
    if (Object.keys(fieldErrors).length > 0) return { fieldErrors, message: null };
  }
  if (err.code === 'BREED_NOT_FOUND' || err.code === 'BREED_SPECIES_MISMATCH') {
    return { fieldErrors: { breedId: 'breedId' }, message: null };
  }
  if (err.code === 'TOO_MANY_PHOTOS') {
    return { fieldErrors: { photoIds: 'photoIds' }, message: null };
  }
  return { fieldErrors: {}, message: t(`errors.${err.code}`, { defaultValue: generic }) };
}
