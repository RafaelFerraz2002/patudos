import { describe, expect, it } from 'vitest';
import { SIGHTING_FILL_MAX, SIGHTING_FILL_MIN, sightingFillOpacities } from './map-style';

const at = (iso: string) => ({ seenAt: iso });

describe('sightingFillOpacities', () => {
  it('returns nothing for no sightings', () => {
    expect(sightingFillOpacities([])).toEqual([]);
  });

  it('gives a lone sighting the strongest fill, never above 0.12', () => {
    expect(sightingFillOpacities([at('2026-10-01T10:00:00Z')])).toEqual([SIGHTING_FILL_MAX]);
    expect(SIGHTING_FILL_MAX).toBeLessThanOrEqual(0.12);
  });

  it('fades older sightings, keeping the input order', () => {
    const [older, newest, oldest] = sightingFillOpacities([
      at('2026-10-02T10:00:00Z'),
      at('2026-10-03T10:00:00Z'),
      at('2026-10-01T10:00:00Z'),
    ]);
    expect(newest).toBe(SIGHTING_FILL_MAX);
    expect(oldest).toBe(SIGHTING_FILL_MIN);
    expect(older).toBeGreaterThan(oldest!);
    expect(older).toBeLessThan(newest!);
  });

  it('gives sightings at the same time the same fill', () => {
    const same = sightingFillOpacities([at('2026-10-01T10:00:00Z'), at('2026-10-01T10:00:00Z')]);
    expect(same).toEqual([SIGHTING_FILL_MAX, SIGHTING_FILL_MAX]);
  });
});
