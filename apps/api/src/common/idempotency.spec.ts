import { HttpStatus } from '@nestjs/common';
import { AppError } from './errors/app-error.js';
import { IDEMPOTENCY_HEADER, parseIdempotencyKey } from './idempotency.js';

const KEY = '3f2b8c1e-7d4a-4f6b-9c2e-1a5d8e7f9b0c'; // gitleaks:allow (fixture UUID)

describe('parseIdempotencyKey', () => {
  it('names the header', () => {
    expect(IDEMPOTENCY_HEADER).toBe('Idempotency-Key');
  });

  it('returns null when the header is missing or empty', () => {
    expect(parseIdempotencyKey(undefined)).toBeNull();
    expect(parseIdempotencyKey('')).toBeNull();
    expect(parseIdempotencyKey('   ')).toBeNull();
  });

  it('returns a valid UUID (trimmed)', () => {
    expect(parseIdempotencyKey(KEY)).toBe(KEY);
    expect(parseIdempotencyKey(` ${KEY} `)).toBe(KEY);
  });

  it('uses the first value when the header is repeated', () => {
    expect(parseIdempotencyKey([KEY, 'other'])).toBe(KEY);
  });

  it('rejects anything that is not a UUID with a 422 VALIDATION_ERROR', () => {
    let error: unknown;
    try {
      parseIdempotencyKey('not-a-uuid');
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.getStatus()).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(appError.code).toBe('VALIDATION_ERROR');
    expect(appError.message).toBe('Idempotency-Key must be a UUID');
    expect(appError.details).toEqual([
      { field: 'Idempotency-Key', constraints: ['isUuid'] },
    ]);
  });
});
