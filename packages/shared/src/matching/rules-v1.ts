/**
 * Rules-based matching between a lost-animal alert and a found report (PLAN §4).
 * Pure functions, no I/O: the API strategy feeds them candidates from the DB.
 */
import type { MatchReasonCode } from '../api/matches.js';
import type { LatLng } from '../api/social.js';
import { SIZE, type Color, type Sex, type Size, type Species } from '../enums.js';

export const MATCH_STRATEGY_RULES_V1 = 'rules-v1';
export const MATCH_THRESHOLD = 40;
export const MATCH_MAX_DISTANCE_KM = 30;
const DAY_MS = 86_400_000;
export const MATCH_WINDOW_BEFORE_MS = 1 * DAY_MS;
export const MATCH_WINDOW_AFTER_MS = 60 * DAY_MS;

const POINTS = {
  distance: 35,
  time: 20,
  sameSize: 15,
  similarSize: 5,
  colors: 20,
  sameSex: 10,
  unknownSex: 5,
};
/** Jaccard index from which colours count as a match rather than partial. */
const COLORS_MATCH_MIN = 0.5;

export interface MatchLostInput {
  species: Species;
  size: Size;
  colors: readonly Color[];
  sex: Sex;
  lastSeenAt: Date;
  lastSeenLocation: LatLng;
}

export interface MatchFoundInput {
  species: Species;
  size: Size;
  colors: readonly Color[];
  sex: Sex;
  foundAt: Date;
  location: LatLng;
}

export interface MatchReason {
  code: MatchReasonCode;
  params?: Record<string, string | number>;
}

export interface MatchResult {
  score: number;
  reasons: MatchReason[];
}

const EARTH_RADIUS_KM = 6371;
const DEG = Math.PI / 180;

/** Great-circle distance in kilometres (haversine), same formula as the API geo helper. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function intersectionSize(a: readonly string[], b: readonly string[]): number {
  const setB = new Set(b);
  return new Set(a.filter((x) => setB.has(x))).size;
}

/** |A∩B| / |A∪B| over the distinct values; 0 when both are empty. */
export function jaccard(a: readonly string[], b: readonly string[]): number {
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : intersectionSize(a, b) / union;
}

/** Index distance between two sizes in SIZE (0 same, 1 adjacent, 2 opposite). */
export function sizeDistance(a: Size, b: Size): number {
  return Math.abs(SIZE.indexOf(a) - SIZE.indexOf(b));
}

/** Returns null when a hard filter fails or the score is under MATCH_THRESHOLD. */
export function scoreMatch(lost: MatchLostInput, found: MatchFoundInput): MatchResult | null {
  if (lost.species !== found.species) return null;

  const elapsedMs = found.foundAt.getTime() - lost.lastSeenAt.getTime();
  if (elapsedMs < -MATCH_WINDOW_BEFORE_MS || elapsedMs > MATCH_WINDOW_AFTER_MS) return null;

  // Metre precision, so a point at exactly the limit is not excluded by float noise.
  const km = Math.round(haversineKm(lost.lastSeenLocation, found.location) * 1000) / 1000;
  if (km > MATCH_MAX_DISTANCE_KM) return null;

  const sexKnown = lost.sex !== 'UNKNOWN' && found.sex !== 'UNKNOWN';
  if (sexKnown && lost.sex !== found.sex) return null;

  const reasons: MatchReason[] = [{ code: 'SAME_SPECIES' }];
  let points = 0;

  points += POINTS.distance * (1 - km / MATCH_MAX_DISTANCE_KM);
  reasons.push({ code: 'DISTANCE', params: { km: Math.round(km * 10) / 10 } });

  const elapsedDays = Math.max(0, elapsedMs / DAY_MS);
  points += POINTS.time * (1 - elapsedDays / (MATCH_WINDOW_AFTER_MS / DAY_MS));
  reasons.push({ code: 'TIME', params: { days: Math.round(elapsedDays) } });

  const sizeDiff = sizeDistance(lost.size, found.size);
  if (sizeDiff === 0) {
    points += POINTS.sameSize;
    reasons.push({ code: 'SAME_SIZE' });
  } else if (sizeDiff === 1) {
    points += POINTS.similarSize;
    reasons.push({ code: 'SIMILAR_SIZE' });
  }

  const colors = jaccard(lost.colors, found.colors);
  if (colors > 0) {
    points += POINTS.colors * colors;
    const shared = intersectionSize(lost.colors, found.colors);
    reasons.push({
      code: colors >= COLORS_MATCH_MIN ? 'COLORS_MATCH' : 'COLORS_PARTIAL',
      params: { shared },
    });
  }

  if (sexKnown) {
    points += POINTS.sameSex;
    reasons.push({ code: 'SAME_SEX' });
  } else {
    points += POINTS.unknownSex;
  }

  const score = Math.round(points);
  return score < MATCH_THRESHOLD ? null : { score, reasons };
}
