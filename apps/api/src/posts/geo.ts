/**
 * Pure geographic helpers for posts. The exact point where a post was made is never
 * stored: `fuzzLatLng` moves it 100–300 m in a random direction before it reaches the DB.
 */
export interface LatLng {
  lat: number;
  lng: number;
}

export const FUZZ_MIN_M = 100;
export const FUZZ_MAX_M = 300;
const EARTH_RADIUS_M = 6_371_000;
const DEG = Math.PI / 180;

/**
 * Random offset of FUZZ_MIN_M..FUZZ_MAX_M metres in a uniformly random bearing.
 * `rng` must return numbers in [0, 1) (injectable for deterministic tests).
 */
export function fuzzLatLng(
  point: LatLng,
  rng: () => number = Math.random,
): LatLng {
  const distance = FUZZ_MIN_M + rng() * (FUZZ_MAX_M - FUZZ_MIN_M);
  const bearing = rng() * 2 * Math.PI;
  const dLat = (distance * Math.cos(bearing)) / EARTH_RADIUS_M;
  const cosLat = Math.max(Math.cos(point.lat * DEG), 1e-9);
  const dLng = (distance * Math.sin(bearing)) / (EARTH_RADIUS_M * cosLat);
  return {
    lat: clamp(point.lat + dLat / DEG, -90, 90),
    lng: wrapLng(point.lng + dLng / DEG),
  };
}

/** Great-circle distance in metres (haversine). */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Metres → kilometres rounded to one decimal (what the nearby feed returns). */
export function metresToKm1(metres: number): number {
  return Math.round(metres / 100) / 10;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function wrapLng(lng: number): number {
  let v = lng;
  while (v > 180) v -= 360;
  while (v < -180) v += 360;
  return v;
}
