import { AUTH_ERROR_CODES, COMMON_ERROR_CODES } from '@patudos/shared';
import { ApiClientError } from '@/api/client';

export function getErrorCode(error: unknown): string | null {
  return error instanceof ApiClientError ? error.code : null;
}

/**
 * i18n key for an error thrown by the API client: `auth.errors.<CODE>` for auth codes,
 * `errors.<CODE>` for the generic ones, otherwise the generic "something went wrong".
 */
export function errorMessageKey(error: unknown): string {
  const code = getErrorCode(error);
  if (code && Object.hasOwn(AUTH_ERROR_CODES, code)) return `auth.errors.${code}`;
  if (code && Object.hasOwn(COMMON_ERROR_CODES, code)) return `errors.${code}`;
  return `errors.${COMMON_ERROR_CODES.INTERNAL_ERROR}`;
}

/** Error codes that belong to one specific form field rather than the whole form. */
const FIELD_BY_CODE: Record<string, string> = {
  [AUTH_ERROR_CODES.EMAIL_TAKEN]: 'email',
  [AUTH_ERROR_CODES.INVALID_RESET_CODE]: 'code',
  [AUTH_ERROR_CODES.WRONG_PASSWORD]: 'password',
};

export function fieldForError(error: unknown): string | null {
  const code = getErrorCode(error);
  return (code && FIELD_BY_CODE[code]) || null;
}
