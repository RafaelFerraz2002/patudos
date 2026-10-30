import { ALERT_DESCRIPTION_MAX, SIGHTING_NOTE_MAX } from '@patudos/shared';
import {
  alertIssuesToErrors,
  eurosToCents,
  formatEuros,
  presetToIso,
  sightingIssuesToErrors,
  validateAlertForm,
  validateSightingForm,
} from './form-mapping';

// Local wall-clock instants (the calendar presets work in the device time zone).
const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min);

describe('presetToIso', () => {
  const now = at(2026, 9, 26, 14, 30);

  it('"now" is the current instant', () => {
    expect(presetToIso('now', now)).toBe(now.toISOString());
  });

  it('"oneHourAgo" subtracts an hour', () => {
    expect(presetToIso('oneHourAgo', now)).toBe(at(2026, 9, 26, 13, 30).toISOString());
  });

  it('"thisMorning" is today at 08:00 once it is past 08:00', () => {
    expect(presetToIso('thisMorning', now)).toBe(at(2026, 9, 26, 8).toISOString());
    expect(presetToIso('thisMorning', at(2026, 9, 26, 8))).toBe(at(2026, 9, 26, 8).toISOString());
  });

  it('"thisMorning" is yesterday at 08:00 before 08:00', () => {
    expect(presetToIso('thisMorning', at(2026, 9, 26, 6, 45))).toBe(
      at(2026, 9, 25, 8).toISOString(),
    );
    // Across a month boundary.
    expect(presetToIso('thisMorning', at(2026, 10, 1, 2))).toBe(at(2026, 9, 30, 8).toISOString());
  });

  it('"yesterday" is the same time on the previous day', () => {
    expect(presetToIso('yesterday', now)).toBe(at(2026, 9, 25, 14, 30).toISOString());
  });
});

describe('eurosToCents', () => {
  it('accepts a comma or a dot as the decimal separator', () => {
    expect(eurosToCents('12,50')).toBe(1250);
    expect(eurosToCents('12.50')).toBe(1250);
    expect(eurosToCents('12,5')).toBe(1250);
    expect(eurosToCents('0,99')).toBe(99);
  });

  it('accepts whole euros, spaces and the euro sign', () => {
    expect(eurosToCents('50')).toBe(5000);
    expect(eurosToCents(' 1 000 € ')).toBe(100000);
  });

  it('rounds extra decimals half up without float drift', () => {
    expect(eurosToCents('12,555')).toBe(1256);
    expect(eurosToCents('12,554')).toBe(1255);
    expect(eurosToCents('0.005')).toBe(1);
  });

  it('rejects anything that is not a plain amount', () => {
    expect(eurosToCents('')).toBeNull();
    expect(eurosToCents('abc')).toBeNull();
    expect(eurosToCents('-5')).toBeNull();
    expect(eurosToCents('1,2,3')).toBeNull();
    expect(eurosToCents('12,')).toBeNull();
  });
});

describe('formatEuros', () => {
  it('drops decimals for whole amounts and keeps two otherwise', () => {
    expect(formatEuros(5000, 'en')).toBe('50');
    expect(formatEuros(1250, 'en')).toBe('12.50');
  });
});

const ANIMAL_ID = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';
const NOW = new Date('2026-09-26T12:00:00.000Z');
const valid = {
  animalId: ANIMAL_ID,
  lastSeenAt: '2026-09-26T11:00:00.000Z',
  location: { lat: 41.15, lng: -8.61 },
  description: '  Coleira vermelha  ',
  reward: '',
};

describe('validateAlertForm', () => {
  it('builds the API body (trimmed description, null reward when empty)', () => {
    expect(validateAlertForm(valid, NOW)).toEqual({
      ok: true,
      body: {
        animalId: ANIMAL_ID,
        lastSeenAt: '2026-09-26T11:00:00.000Z',
        lastSeenLocation: { lat: 41.15, lng: -8.61 },
        description: 'Coleira vermelha',
        rewardCents: null,
      },
    });
  });

  it('converts the reward to cents and sends a blank description as null', () => {
    const result = validateAlertForm({ ...valid, description: '   ', reward: '25,5' }, NOW);
    expect(result).toMatchObject({ ok: true, body: { description: null, rewardCents: 2550 } });
  });

  it('maps every invalid field to its message key', () => {
    const result = validateAlertForm(
      {
        animalId: null,
        lastSeenAt: '',
        location: null,
        description: 'x'.repeat(ALERT_DESCRIPTION_MAX + 1),
        reward: 'muito',
      },
      NOW,
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        animalId: { key: 'alerts.form.errors.animalId' },
        lastSeenAt: { key: 'alerts.form.errors.lastSeenAt' },
        lastSeenLocation: { key: 'alerts.form.errors.lastSeenLocation' },
        description: {
          key: 'alerts.form.errors.description',
          params: { max: ALERT_DESCRIPTION_MAX },
        },
        rewardCents: { key: 'alerts.form.errors.rewardCents' },
      },
    });
  });

  it('rejects rewards above the maximum', () => {
    const result = validateAlertForm({ ...valid, reward: '10001' }, NOW);
    expect(result).toEqual({
      ok: false,
      errors: { rewardCents: { key: 'alerts.form.errors.rewardCents' } },
    });
  });

  it('rejects a last-seen time in the future', () => {
    const result = validateAlertForm({ ...valid, lastSeenAt: '2026-09-26T13:00:00.000Z' }, NOW);
    expect(result).toEqual({
      ok: false,
      errors: { lastSeenAt: { key: 'alerts.form.errors.LAST_SEEN_IN_FUTURE' } },
    });
  });
});

describe('alertIssuesToErrors', () => {
  it('maps API validation details (nested fields too) and ignores unknown ones', () => {
    expect(
      alertIssuesToErrors([
        { field: 'lastSeenLocation.lat' },
        { field: 'status' },
        { field: 'rewardCents' },
      ]),
    ).toEqual({
      lastSeenLocation: { key: 'alerts.form.errors.lastSeenLocation' },
      rewardCents: { key: 'alerts.form.errors.rewardCents' },
    });
  });
});

describe('validateSightingForm', () => {
  const sighting = {
    seenAt: '2026-09-26T11:30:00.000Z',
    location: { lat: 41.15, lng: -8.61 },
    note: ' ia para o rio ',
    photoId: null,
  };

  it('builds the body without a photo id when there is no photo', () => {
    expect(validateSightingForm(sighting, NOW)).toEqual({
      ok: true,
      body: { seenAt: sighting.seenAt, location: sighting.location, note: 'ia para o rio' },
    });
  });

  it('includes the uploaded photo id', () => {
    const photoId = '7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60';
    expect(validateSightingForm({ ...sighting, photoId }, NOW)).toMatchObject({
      ok: true,
      body: { photoId },
    });
  });

  it('maps invalid fields to the sighting messages', () => {
    expect(
      validateSightingForm(
        { seenAt: '', location: null, note: 'x'.repeat(SIGHTING_NOTE_MAX + 1), photoId: null },
        NOW,
      ),
    ).toEqual({
      ok: false,
      errors: {
        seenAt: { key: 'sightings.form.errors.seenAt' },
        location: { key: 'sightings.form.errors.location' },
        note: { key: 'sightings.form.errors.note', params: { max: SIGHTING_NOTE_MAX } },
      },
    });
  });

  it('rejects a sighting more than 5 min in the future, with the API code message', () => {
    expect(
      validateSightingForm({ ...sighting, seenAt: '2026-09-26T15:00:00.000Z' }, NOW),
    ).toMatchObject({
      ok: false,
      errors: { seenAt: { key: 'sightings.form.errors.SEEN_AT_IN_FUTURE' } },
    });
    // Clock-skew tolerance, like the API.
    expect(
      validateSightingForm({ ...sighting, seenAt: '2026-09-26T12:04:00.000Z' }, NOW),
    ).toMatchObject({ ok: true });
  });

  it('applies the API lower bound: at most 7 days before the alert lastSeenAt', () => {
    const lastSeenAt = '2026-09-25T12:00:00.000Z';
    // Six days before the reported loss: the owner published late — accepted.
    expect(
      validateSightingForm({ ...sighting, seenAt: '2026-09-19T12:00:00.000Z' }, NOW, lastSeenAt),
    ).toMatchObject({ ok: true });
    expect(
      validateSightingForm({ ...sighting, seenAt: '2026-09-18T11:59:00.000Z' }, NOW, lastSeenAt),
    ).toEqual({
      ok: false,
      errors: { seenAt: { key: 'sightings.form.errors.SEEN_AT_BEFORE_LOSS' } },
    });
    // Without the alert date only the future bound applies.
    expect(
      validateSightingForm({ ...sighting, seenAt: '2026-01-01T00:00:00.000Z' }, NOW),
    ).toMatchObject({ ok: true });
  });
});

describe('validateSightingForm — "Está comigo"', () => {
  const base = {
    seenAt: '2026-09-26T11:30:00.000Z',
    location: { lat: 41.15, lng: -8.61 },
    note: 'Está comigo em casa',
    photoId: null,
  };

  it('sends kind HAVE_IT with the phone as typed (the API normalizes it)', () => {
    expect(
      validateSightingForm({ ...base, kind: 'HAVE_IT', contactPhone: ' 912 345 678 ' }, NOW),
    ).toEqual({
      ok: true,
      body: {
        seenAt: base.seenAt,
        location: base.location,
        note: 'Está comigo em casa',
        kind: 'HAVE_IT',
        contactPhone: '912 345 678',
      },
    });
  });

  it('the phone is optional (the owner can message a signed-in finder)', () => {
    expect(validateSightingForm({ ...base, kind: 'HAVE_IT', contactPhone: '  ' }, NOW)).toEqual({
      ok: true,
      body: { seenAt: base.seenAt, location: base.location, note: base.note, kind: 'HAVE_IT' },
    });
  });

  it('rejects a phone the API would refuse', () => {
    expect(
      validateSightingForm({ ...base, kind: 'HAVE_IT', contactPhone: 'liga-me' }, NOW),
    ).toEqual({
      ok: false,
      errors: { contactPhone: { key: 'sightings.form.errors.contactPhone' } },
    });
  });

  it('"Vi-o" never sends a kind or a phone', () => {
    const result = validateSightingForm({ ...base, kind: 'SEEN', contactPhone: '912345678' }, NOW);
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.body).not.toHaveProperty('kind');
    expect(result.ok && result.body).not.toHaveProperty('contactPhone');
  });
});

describe('sightingIssuesToErrors', () => {
  it('keeps the SEEN_AT_* code of a zod refine on the date field', () => {
    expect(
      sightingIssuesToErrors([
        { path: ['seenAt'], message: 'SEEN_AT_IN_FUTURE' },
        { path: ['location', 'lat'], message: 'Too big' },
      ]),
    ).toEqual({
      seenAt: { key: 'sightings.form.errors.SEEN_AT_IN_FUTURE' },
      location: { key: 'sightings.form.errors.location' },
    });
    expect(sightingIssuesToErrors([{ path: ['seenAt'], message: 'Invalid ISO datetime' }])).toEqual(
      { seenAt: { key: 'sightings.form.errors.seenAt' } },
    );
  });
});
