import { createHash } from 'node:crypto';

/**
 * Pure geographic helpers. The exact point where a post was made is never stored:
 * `fuzzByCell` moves it ~150–250 m with an offset derived from the author and the 100 m
 * cell, so ten posts from home store the same point (no samples to average). The alert
 * zone uses `fuzzDeterministic` with a per-user seed for the same reason. `fuzzLatLng`
 * (random per write) is kept for sightings and found reports, whose points come from
 * different people and places.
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
  return offset(point, distance, bearing);
}

/** Moves `point` `distance` metres along `bearing` (radians, clockwise from north). */
function offset(point: LatLng, distance: number, bearing: number): LatLng {
  const dLat = (distance * Math.cos(bearing)) / EARTH_RADIUS_M;
  const cosLat = Math.max(Math.cos(point.lat * DEG), 1e-9);
  const dLng = (distance * Math.sin(bearing)) / (EARTH_RADIUS_M * cosLat);
  return {
    lat: clamp(point.lat + dLat / DEG, -90, 90),
    lng: wrapLng(point.lng + dLng / DEG),
  };
}

export interface DeterministicFuzzOptions {
  /** Minimum offset in metres before snapping. */
  minM: number;
  /** Maximum offset in metres before snapping. */
  maxM: number;
  /** Grid cell size in metres the result is snapped to. */
  gridM: number;
}

const METRES_PER_DEG_LAT = 111_320;

/**
 * Offsets `point` by a bearing and distance derived from `sha256(seed)` (bytes 0–3 → bearing,
 * bytes 4–7 → distance in minM..maxM), then snaps the result to a `gridM` grid. The same point
 * and seed always give the same output; snapping can add up to ~gridM·√2/2 metres.
 */
export function fuzzDeterministic(
  point: LatLng,
  seed: string,
  opts: DeterministicFuzzOptions = { minM: 150, maxM: 250, gridM: 100 },
): LatLng {
  const digest = createHash('sha256').update(seed).digest();
  const u0 = digest.readUInt32BE(0) / 2 ** 32;
  const u1 = digest.readUInt32BE(4) / 2 ** 32;
  const bearing = u0 * 2 * Math.PI;
  const distance = opts.minM + u1 * (opts.maxM - opts.minM);
  return snapToGrid(offset(point, distance, bearing), opts.gridM);
}

/** Snaps `point` to the nearest node of a `gridM`-metre grid (lng step depends on lat). */
export function snapToGrid(point: LatLng, gridM: number): LatLng {
  const latStep = gridM / METRES_PER_DEG_LAT;
  const lat = clamp(Math.round(point.lat / latStep) * latStep, -90, 90);
  const lngStep =
    gridM / (METRES_PER_DEG_LAT * Math.max(Math.cos(lat * DEG), 1e-9));
  const lng = wrapLng(Math.round(point.lng / lngStep) * lngStep);
  return { lat, lng };
}

/**
 * Deterministic fuzz per (seed, grid cell): the input is first snapped to its `gridM` cell
 * and the offset is derived from `seed` + that cell, so every point of the same cell yields
 * exactly the same output (GPS jitter at home gives no fresh samples), while each cell gets
 * its own offset (knowing one real place of the author does not reveal the others).
 * `seed` should include the author id and GEO_FUZZ_SECRET.
 */
export function fuzzByCell(
  point: LatLng,
  seed: string,
  opts: DeterministicFuzzOptions = { minM: 150, maxM: 250, gridM: 100 },
): LatLng {
  const cell = snapToGrid(point, opts.gridM);
  const cellKey = `${cell.lat.toFixed(6)},${cell.lng.toFixed(6)}`;
  return fuzzDeterministic(cell, `${seed}:${cellKey}`, opts);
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

/**
 * Metres → whole kilometres, never below 1 (the "Perto de ti" feed): a sub-km distance
 * would let a caller measure the stored point precisely from a few query points.
 */
export function metresToWholeKm(metres: number): number {
  return Math.max(1, Math.round(metres / 1000));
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
