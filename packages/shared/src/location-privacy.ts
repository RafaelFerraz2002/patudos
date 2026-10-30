/**
 * Location fuzz parameters, in metres — the single source for the API (`apps/api/src/common/geo.ts`)
 * and for the numbers the privacy policy states (decision 223). Change them here and the policy
 * test (`apps/web/src/lib/legal/legal.test.ts`) tells you which sentence to rewrite.
 */

/** Sightings and found reports: random offset per write, never snapped (`fuzzLatLng`). */
export const POINT_FUZZ = { minM: 100, maxM: 300 } as const;

/** Alert zone: deterministic offset, then snapped to a `gridM` grid (`fuzzDeterministic`). */
export const ALERT_ZONE_FUZZ = { minM: 150, maxM: 250, gridM: 100 } as const;

/**
 * Posts: the point is reduced to the centre of its `cellM` cell and that centre is moved
 * minM..maxM (`fuzzPostLocation`). The offset starts beyond the cell half-diagonal (~354 m).
 */
export const POST_LOCATION_FUZZ = { cellM: 500, minM: 550, maxM: 750 } as const;

/** Largest distance from a point to the node of a `cellM` grid it snaps to (half the diagonal). */
export function halfDiagonalM(cellM: number): number {
  return (cellM * Math.SQRT2) / 2;
}

export interface DistanceBoundsM {
  min: number;
  max: number;
}

/**
 * Distance between the real point and the stored one, in metres. A snap (before or after the
 * offset) can move the point up to half a cell diagonal in any direction, so it widens the
 * offset range on both sides.
 */
export const POINT_FUZZ_BOUNDS_M: DistanceBoundsM = {
  min: POINT_FUZZ.minM,
  max: POINT_FUZZ.maxM,
};
export const ALERT_ZONE_FUZZ_BOUNDS_M: DistanceBoundsM = {
  min: ALERT_ZONE_FUZZ.minM - halfDiagonalM(ALERT_ZONE_FUZZ.gridM),
  max: ALERT_ZONE_FUZZ.maxM + halfDiagonalM(ALERT_ZONE_FUZZ.gridM),
};
export const POST_LOCATION_FUZZ_BOUNDS_M: DistanceBoundsM = {
  min: POST_LOCATION_FUZZ.minM - halfDiagonalM(POST_LOCATION_FUZZ.cellM),
  max: POST_LOCATION_FUZZ.maxM + halfDiagonalM(POST_LOCATION_FUZZ.cellM),
};
