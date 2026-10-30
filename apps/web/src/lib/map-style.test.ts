import { describe, expect, it } from 'vitest';
import {
  SIGHTING_COLOR,
  SIGHTING_FILL_MAX,
  SIGHTING_FILL_MIN,
  sightingFillOpacities,
  sightingOutlineOpacity,
} from './map-style';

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

/** OSM's land colour, the usual background around a sighting circle. */
const OSM_LAND = '#f2efe9';

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('sightingOutlineOpacity', () => {
  it('draws the newest sighting fully opaque and fades older ones only a little', () => {
    expect(sightingOutlineOpacity(SIGHTING_FILL_MAX)).toBe(1);
    const oldest = sightingOutlineOpacity(SIGHTING_FILL_MIN);
    expect(oldest).toBeLessThan(1);
    expect(sightingOutlineOpacity(0.08)).toBeGreaterThan(oldest);
  });

  it('keeps even the oldest outline at 3:1 or more against the map (WCAG 1.4.11)', () => {
    const alpha = sightingOutlineOpacity(SIGHTING_FILL_MIN);
    const fg = rgb(SIGHTING_COLOR);
    const bg = rgb(OSM_LAND);
    const blended = fg.map((c, i) => alpha * c + (1 - alpha) * bg[i]!) as [number, number, number];
    expect(contrast(blended, bg)).toBeGreaterThanOrEqual(3);
  });
});
