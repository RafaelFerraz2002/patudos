/** Colour of the approximate-sighting circles (and of their legend), the light theme's primary. */
export const SIGHTING_COLOR = '#c2410c';

/**
 * Fill of the approximate-sighting circles on the alert map: light enough that 20 overlapping
 * 300 m circles still show the streets, and fainter the older the sighting (linear on time
 * between the oldest and the newest).
 */
export const SIGHTING_FILL_MAX = 0.12;
export const SIGHTING_FILL_MIN = 0.04;

export function sightingFillOpacities(sightings: readonly { seenAt: string }[]): number[] {
  const times = sightings.map((s) => Date.parse(s.seenAt));
  const newest = Math.max(...times);
  const oldest = Math.min(...times);
  const span = newest - oldest;
  return times.map((time) => {
    if (span <= 0) return SIGHTING_FILL_MAX;
    const age = (newest - time) / span;
    return SIGHTING_FILL_MIN + (1 - age) * (SIGHTING_FILL_MAX - SIGHTING_FILL_MIN);
  });
}

/**
 * Outline opacity for a circle with this fill. Only the fill carries the age: the outline goes
 * from fully opaque (newest) down to SIGHTING_OUTLINE_MIN, which keeps #c2410c at 3:1 or more
 * against the map's land colour (WCAG 1.4.11), so an older sighting is still easy to spot.
 */
export const SIGHTING_OUTLINE_MIN = 0.85;

export function sightingOutlineOpacity(fill: number): number {
  const t = (fill - SIGHTING_FILL_MIN) / (SIGHTING_FILL_MAX - SIGHTING_FILL_MIN);
  return SIGHTING_OUTLINE_MIN + Math.min(1, Math.max(0, t)) * (1 - SIGHTING_OUTLINE_MIN);
}
