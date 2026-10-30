import { describe, expect, it } from 'vitest';
import {
  createSightingBodySchema,
  publicSightingBodySchema,
  SIGHTING_BEFORE_LOSS_TOLERANCE_MS,
  SIGHTING_FUTURE_TOLERANCE_MS,
  sightingSeenAtError,
} from './alerts.js';

const NOW = Date.parse('2026-10-26T12:00:00.000Z');
const LOST = NOW - 3 * 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

describe('sightingSeenAtError', () => {
  it('accepts the clock-skew tolerance ahead and refuses beyond it', () => {
    expect(sightingSeenAtError(iso(NOW + SIGHTING_FUTURE_TOLERANCE_MS), iso(LOST), NOW)).toBeNull();
    expect(sightingSeenAtError(iso(NOW + SIGHTING_FUTURE_TOLERANCE_MS + 1), iso(LOST), NOW)).toBe(
      'SEEN_AT_IN_FUTURE',
    );
    expect(sightingSeenAtError('2099-01-01T00:00:00.000Z', null, NOW)).toBe('SEEN_AT_IN_FUTURE');
  });

  it('accepts up to 7 days before the loss and refuses earlier dates', () => {
    expect(
      sightingSeenAtError(iso(LOST - SIGHTING_BEFORE_LOSS_TOLERANCE_MS), iso(LOST), NOW),
    ).toBeNull();
    expect(
      sightingSeenAtError(iso(LOST - SIGHTING_BEFORE_LOSS_TOLERANCE_MS - 1), new Date(LOST), NOW),
    ).toBe('SEEN_AT_BEFORE_LOSS');
    // The owner published a few days late (lastSeenAt defaults to "now" in the form).
    expect(sightingSeenAtError(iso(LOST - 5 * 86_400_000), iso(LOST), NOW)).toBeNull();
    expect(SIGHTING_BEFORE_LOSS_TOLERANCE_MS).toBe(7 * 86_400_000);
    expect(sightingSeenAtError('1970-01-01T00:00:00.000Z', iso(LOST), NOW)).toBe(
      'SEEN_AT_BEFORE_LOSS',
    );
  });

  it('without lastSeenAt only the future bound applies; invalid dates are left to the schema', () => {
    expect(sightingSeenAtError('1970-01-01T00:00:00.000Z', null, NOW)).toBeNull();
    expect(sightingSeenAtError('ontem', iso(LOST), NOW)).toBeNull();
  });
});

describe('sighting body schemas', () => {
  const location = { lat: 41.16, lng: -8.63 };
  const farFuture = '2099-01-01T00:00:00.000Z';

  it('reject a seenAt in the future on the seenAt field', () => {
    for (const schema of [createSightingBodySchema, publicSightingBodySchema]) {
      const parsed = schema.safeParse({ seenAt: farFuture, location });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues).toEqual([
        expect.objectContaining({ path: ['seenAt'], message: 'SEEN_AT_IN_FUTURE' }),
      ]);
      expect(schema.safeParse({ seenAt: new Date().toISOString(), location }).success).toBe(true);
    }
  });

  it('the signed-in body takes kind HAVE_IT with a phone (same phone rule as the web)', () => {
    const now = new Date().toISOString();
    const parsed = createSightingBodySchema.safeParse({
      seenAt: now,
      location,
      kind: 'HAVE_IT',
      contactPhone: '+351 912 345 678',
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.contactPhone).toBe('+351912345678');
    const bad = createSightingBodySchema.safeParse({
      seenAt: now,
      location,
      kind: 'HAVE_IT',
      contactPhone: '12ab',
    });
    expect(bad.error?.issues).toEqual([expect.objectContaining({ path: ['contactPhone'] })]);
    expect(createSightingBodySchema.safeParse({ seenAt: now, location, kind: 'X' }).success).toBe(
      false,
    );
    // The anonymous "Vi este animal" never takes a kind or a phone.
    expect(
      publicSightingBodySchema.safeParse({ seenAt: now, location, kind: 'HAVE_IT' }).data,
    ).not.toHaveProperty('kind');
  });
});
