import { ApiClientError } from '@/api/client';
import { describeAlertError, describeSightingError } from './api-errors';

/** Returns the key (or its defaultValue when the key is "unknown"), like i18next would. */
const known = new Set([
  'alerts.form.errors.generic',
  'alerts.form.errors.ALERT_ALREADY_ACTIVE',
  'sightings.form.errors.generic',
  'sightings.form.errors.CANNOT_SIGHT_OWN_ALERT',
  'errors.RATE_LIMITED',
]);
const t = (key: string, options?: Record<string, unknown>) =>
  known.has(key) ? key : String(options?.defaultValue ?? key);

const apiError = (statusCode: number, code: string, details?: unknown) =>
  new ApiClientError({ statusCode, code, message: code, details });

describe('describeAlertError', () => {
  it('maps 422 details onto the form fields', () => {
    expect(
      describeAlertError(apiError(422, 'VALIDATION_ERROR', [{ field: 'rewardCents' }]), t),
    ).toEqual({
      fieldErrors: { rewardCents: { key: 'alerts.form.errors.rewardCents' } },
      message: null,
    });
  });

  it('shows a future last-seen date under the date field', () => {
    expect(describeAlertError(apiError(422, 'LAST_SEEN_IN_FUTURE'), t).fieldErrors).toEqual({
      lastSeenAt: { key: 'alerts.form.errors.LAST_SEEN_IN_FUTURE' },
    });
  });

  it('prefers the form message, then the shared one, then the generic one', () => {
    expect(describeAlertError(apiError(422, 'ALERT_ALREADY_ACTIVE'), t).message).toBe(
      'alerts.form.errors.ALERT_ALREADY_ACTIVE',
    );
    expect(describeAlertError(apiError(429, 'RATE_LIMITED'), t).message).toBe(
      'errors.RATE_LIMITED',
    );
    expect(describeAlertError(apiError(500, 'WHATEVER'), t).message).toBe(
      'alerts.form.errors.generic',
    );
    expect(describeAlertError(new Error('boom'), t).message).toBe('alerts.form.errors.generic');
  });
});

describe('describeSightingError', () => {
  it('maps details and codes', () => {
    expect(
      describeSightingError(apiError(422, 'VALIDATION_ERROR', [{ field: 'location.lng' }]), t),
    ).toEqual({
      fieldErrors: { location: { key: 'sightings.form.errors.location' } },
      message: null,
    });
    expect(describeSightingError(apiError(422, 'CANNOT_SIGHT_OWN_ALERT'), t).message).toBe(
      'sightings.form.errors.CANNOT_SIGHT_OWN_ALERT',
    );
  });

  it('shows SEEN_AT_IN_FUTURE / SEEN_AT_BEFORE_LOSS under the date field', () => {
    for (const code of ['SEEN_AT_IN_FUTURE', 'SEEN_AT_BEFORE_LOSS']) {
      expect(describeSightingError(apiError(422, code), t)).toEqual({
        fieldErrors: { seenAt: { key: `sightings.form.errors.${code}` } },
        message: null,
      });
    }
  });
});
