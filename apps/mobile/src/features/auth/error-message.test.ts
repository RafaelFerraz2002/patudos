import { ApiClientError } from '@/api/client';
import { errorMessageKey, fieldForError, getErrorCode } from './error-message';

const apiError = (code: string, statusCode = 400) =>
  new ApiClientError({ statusCode, code, message: code });

describe('errorMessageKey', () => {
  it('maps auth codes to auth.errors.*', () => {
    expect(errorMessageKey(apiError('EMAIL_TAKEN', 409))).toBe('auth.errors.EMAIL_TAKEN');
    expect(errorMessageKey(apiError('INVALID_CREDENTIALS', 401))).toBe(
      'auth.errors.INVALID_CREDENTIALS',
    );
    expect(errorMessageKey(apiError('WRONG_PASSWORD', 401))).toBe('auth.errors.WRONG_PASSWORD');
  });

  it('maps the Google sign-in codes to auth.errors.* (none of them is a field error)', () => {
    for (const code of [
      'GOOGLE_SIGN_IN_DISABLED',
      'INVALID_GOOGLE_TOKEN',
      'GOOGLE_LINK_REQUIRES_PASSWORD',
      'GOOGLE_EMAIL_UNVERIFIED',
      'GOOGLE_ACCOUNT_CONFLICT',
      'GOOGLE_ACCOUNT_MISMATCH',
    ]) {
      expect(errorMessageKey(apiError(code))).toBe(`auth.errors.${code}`);
      expect(fieldForError(apiError(code))).toBeNull();
    }
  });

  it('falls back to the common errors.* keys', () => {
    expect(errorMessageKey(apiError('RATE_LIMITED', 429))).toBe('errors.RATE_LIMITED');
    expect(errorMessageKey(apiError('NETWORK_ERROR', 0))).toBe('errors.NETWORK_ERROR');
  });

  it('uses INTERNAL_ERROR for unknown codes and non-API errors', () => {
    expect(errorMessageKey(apiError('HTTP_502', 502))).toBe('errors.INTERNAL_ERROR');
    expect(errorMessageKey(new Error('boom'))).toBe('errors.INTERNAL_ERROR');
    expect(errorMessageKey(undefined)).toBe('errors.INTERNAL_ERROR');
  });

  it('does not treat prototype properties as codes', () => {
    expect(errorMessageKey(apiError('toString'))).toBe('errors.INTERNAL_ERROR');
  });
});

describe('getErrorCode / fieldForError', () => {
  it('extracts the code only from ApiClientError', () => {
    expect(getErrorCode(apiError('EMAIL_TAKEN'))).toBe('EMAIL_TAKEN');
    expect(getErrorCode(new Error('x'))).toBeNull();
  });

  it('points field-specific codes at their field', () => {
    expect(fieldForError(apiError('EMAIL_TAKEN'))).toBe('email');
    expect(fieldForError(apiError('INVALID_RESET_CODE'))).toBe('code');
    expect(fieldForError(apiError('WRONG_PASSWORD'))).toBe('password');
    expect(fieldForError(apiError('INVALID_CREDENTIALS'))).toBeNull();
  });
});
