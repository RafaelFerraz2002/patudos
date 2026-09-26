import { ApiClientError } from '@/api/client';
import { describeFoundError } from './api-errors';

const known = new Set(['found.form.errors.generic', 'errors.RATE_LIMITED']);
const t = (key: string, options?: Record<string, unknown>) =>
  known.has(key) ? key : String(options?.defaultValue ?? key);

const apiError = (statusCode: number, code: string, details?: unknown) =>
  new ApiClientError({ statusCode, code, message: code, details });

describe('describeFoundError', () => {
  it('maps 422 details onto the form fields', () => {
    expect(
      describeFoundError(
        apiError(422, 'VALIDATION_ERROR', [{ field: 'colors' }, { field: 'location.lat' }]),
        t,
      ),
    ).toEqual({
      fieldErrors: {
        colors: { key: 'found.form.errors.colors' },
        location: { key: 'found.form.errors.location' },
      },
      message: null,
    });
  });

  it('shows a future date under the date field', () => {
    expect(describeFoundError(apiError(422, 'FOUND_AT_IN_FUTURE'), t)).toEqual({
      fieldErrors: { foundAt: { key: 'found.form.errors.FOUND_AT_IN_FUTURE' } },
      message: null,
    });
  });

  it('falls back to the shared error, then to the generic form message', () => {
    expect(describeFoundError(apiError(429, 'RATE_LIMITED'), t).message).toBe(
      'errors.RATE_LIMITED',
    );
    expect(describeFoundError(apiError(500, 'BOOM'), t).message).toBe('found.form.errors.generic');
    expect(describeFoundError(new Error('x'), t).message).toBe('found.form.errors.generic');
  });
});
