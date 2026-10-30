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
