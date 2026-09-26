import { describe, expect, it } from 'vitest';
import type { LatLng } from '../api/social.js';
import {
  MATCH_MAX_DISTANCE_KM,
  MATCH_THRESHOLD,
  haversineKm,
  jaccard,
  scoreMatch,
  sizeDistance,
  type MatchFoundInput,
  type MatchLostInput,
} from './rules-v1.js';

const PORTO: LatLng = { lat: 41.1579, lng: -8.6291 };
const LISBOA: LatLng = { lat: 38.7223, lng: -9.1393 };
const GAIA: LatLng = { lat: 41.1239, lng: -8.6118 };

const DAY_MS = 86_400_000;
/** Kilometres per degree of latitude on the 6371 km sphere haversineKm uses. */
const KM_PER_DEG_LAT = (6371 * Math.PI) / 180;
/** A point `km` due north of `p` (along a meridian, so the haversine distance is exactly `km`). */
const northOf = (p: LatLng, km: number): LatLng => ({
  lat: p.lat + km / KM_PER_DEG_LAT,
  lng: p.lng,
});

const LAST_SEEN_AT = new Date('2026-09-20T10:00:00.000Z');
const at = (offsetMs: number) => new Date(LAST_SEEN_AT.getTime() + offsetMs);

const lost: MatchLostInput = {
  species: 'DOG',
  size: 'MEDIUM',
  colors: ['BLACK', 'WHITE'],
  sex: 'MALE',
  lastSeenAt: LAST_SEEN_AT,
  lastSeenLocation: PORTO,
};

/** A found report of exactly the lost animal, at the same place and time. */
function found(overrides: Partial<MatchFoundInput> = {}): MatchFoundInput {
  return {
    species: lost.species,
    size: lost.size,
    colors: [...lost.colors],
    sex: lost.sex,
    foundAt: LAST_SEEN_AT,
    location: PORTO,
    ...overrides,
  };
}

/** Found report that scores only distance + time + 5 (unknown sex): size opposite, colours disjoint. */
function weakFound(overrides: Partial<MatchFoundInput> = {}): MatchFoundInput {
  return found({ size: 'LARGE', colors: ['GOLDEN'], sex: 'UNKNOWN', ...overrides });
}
const weakLost: MatchLostInput = { ...lost, size: 'SMALL' };

describe('haversineKm', () => {
  it('measures Porto → Lisboa at about 274 km', () => {
    expect(Math.abs(haversineKm(PORTO, LISBOA) - 274)).toBeLessThanOrEqual(2);
  });

  it('measures Porto → Vila Nova de Gaia at about 4 km and is symmetric', () => {
    expect(haversineKm(PORTO, GAIA)).toBeCloseTo(4, 0);
    expect(haversineKm(GAIA, PORTO)).toBeCloseTo(haversineKm(PORTO, GAIA), 10);
  });

  it('is 0 for the same point', () => {
    expect(haversineKm(PORTO, PORTO)).toBe(0);
  });
});

describe('jaccard', () => {
  it('is 0 when both sets are empty', () => {
    expect(jaccard([], [])).toBe(0);
  });

  it('is 0 for disjoint sets, 1 for equal sets, |A∩B|/|A∪B| otherwise', () => {
    expect(jaccard(['BLACK'], ['WHITE'])).toBe(0);
    expect(jaccard(['BLACK', 'WHITE'], ['WHITE', 'BLACK'])).toBe(1);
    expect(jaccard(['BLACK', 'WHITE'], ['BLACK', 'BROWN'])).toBeCloseTo(1 / 3, 10);
    expect(jaccard(['BLACK', 'WHITE'], ['BLACK'])).toBe(0.5);
  });

  it('ignores duplicates', () => {
    expect(jaccard(['BLACK', 'BLACK'], ['BLACK'])).toBe(1);
  });
});

describe('sizeDistance', () => {
  it('is the index distance in SIZE', () => {
    expect(sizeDistance('SMALL', 'SMALL')).toBe(0);
    expect(sizeDistance('SMALL', 'MEDIUM')).toBe(1);
    expect(sizeDistance('LARGE', 'MEDIUM')).toBe(1);
    expect(sizeDistance('SMALL', 'LARGE')).toBe(2);
  });
});

describe('scoreMatch — rules-v1', () => {
  it('scores the same animal at the same spot and time as 100 with every reason, in order', () => {
    expect(scoreMatch(lost, found())).toEqual({
      score: 100,
      reasons: [
        { code: 'SAME_SPECIES' },
        { code: 'DISTANCE', params: { km: 0 } },
        { code: 'TIME', params: { days: 0 } },
        { code: 'SAME_SIZE' },
        { code: 'COLORS_MATCH', params: { shared: 2 } },
        { code: 'SAME_SEX' },
      ],
    });
  });

  describe('hard filters', () => {
    it('excludes a different species', () => {
      expect(scoreMatch(lost, found({ species: 'CAT' }))).toBeNull();
    });

    it('excludes a report found more than 1 day before the animal was last seen', () => {
      expect(scoreMatch(lost, found({ foundAt: at(-DAY_MS - 1) }))).toBeNull();
    });

    it('excludes a report found more than 60 days after the animal was last seen', () => {
      expect(scoreMatch(lost, found({ foundAt: at(60 * DAY_MS + 1) }))).toBeNull();
    });

    it('excludes a report more than 30 km away (Porto → Lisboa, and 31 km)', () => {
      expect(scoreMatch(lost, found({ location: LISBOA }))).toBeNull();
      expect(scoreMatch(lost, found({ location: northOf(PORTO, 31) }))).toBeNull();
    });

    it('excludes opposite known sexes', () => {
      expect(scoreMatch(lost, found({ sex: 'FEMALE' }))).toBeNull();
    });
  });

  describe('boundaries', () => {
    it('keeps a report at exactly 30 km, with 0 distance points', () => {
      const result = scoreMatch(lost, found({ location: northOf(PORTO, MATCH_MAX_DISTANCE_KM) }));
      expect(result?.score).toBe(65);
      expect(result?.reasons[1]).toEqual({ code: 'DISTANCE', params: { km: 30 } });
    });

    it('keeps a report found exactly 1 day before last seen, counting as 0 elapsed days', () => {
      const result = scoreMatch(lost, found({ foundAt: at(-DAY_MS) }));
      expect(result?.score).toBe(100);
      expect(result?.reasons[2]).toEqual({ code: 'TIME', params: { days: 0 } });
    });

    it('keeps a report found exactly 60 days after, with 0 time points', () => {
      const result = scoreMatch(lost, found({ foundAt: at(60 * DAY_MS) }));
      expect(result?.score).toBe(80);
      expect(result?.reasons[2]).toEqual({ code: 'TIME', params: { days: 60 } });
    });
  });

  describe('distance', () => {
    it('decays linearly: 15 km gives 17.5 points, rounded up with the rest (17.5 + 20 + 10 = 47.5 → 48)', () => {
      const result = scoreMatch(weakLost, weakFound({ location: northOf(PORTO, 15), sex: 'MALE' }));
      expect(result?.score).toBe(48);
    });

    it('reports the distance rounded to one decimal (Porto → Gaia ≈ 4 km)', () => {
      const result = scoreMatch(lost, found({ location: GAIA }));
      const km = Math.round(haversineKm(PORTO, GAIA) * 10) / 10;
      expect(km).toBeCloseTo(4, 0);
      expect(result?.reasons[1]).toEqual({ code: 'DISTANCE', params: { km } });
      expect(result?.score).toBe(Math.round(100 - 35 * (haversineKm(PORTO, GAIA) / 30)));
    });
  });

  describe('time', () => {
    it('decays linearly: 30 days gives 10 points', () => {
      const result = scoreMatch(lost, found({ foundAt: at(30 * DAY_MS) }));
      expect(result?.score).toBe(90);
      expect(result?.reasons[2]).toEqual({ code: 'TIME', params: { days: 30 } });
    });

    it('reports elapsed days rounded to an integer', () => {
      const result = scoreMatch(lost, found({ foundAt: at(2.6 * DAY_MS) }));
      expect(result?.reasons[2]).toEqual({ code: 'TIME', params: { days: 3 } });
    });
  });

  describe('size', () => {
    it('gives 5 points and SIMILAR_SIZE for adjacent sizes', () => {
      const result = scoreMatch(lost, found({ size: 'SMALL' }));
      expect(result?.score).toBe(90);
      expect(result?.reasons.map((r) => r.code)).toContain('SIMILAR_SIZE');
      expect(result?.reasons.map((r) => r.code)).not.toContain('SAME_SIZE');
    });

    it('gives 0 points and no size reason for opposite sizes', () => {
      const result = scoreMatch({ ...lost, size: 'SMALL' }, found({ size: 'LARGE' }));
      expect(result?.score).toBe(85);
      const codes = result?.reasons.map((r) => r.code);
      expect(codes).not.toContain('SAME_SIZE');
      expect(codes).not.toContain('SIMILAR_SIZE');
    });
  });

  describe('colours', () => {
    it('gives 0 points and no colour reason for disjoint colours', () => {
      const result = scoreMatch(lost, found({ colors: ['GOLDEN'] }));
      expect(result?.score).toBe(80);
      const codes = result?.reasons.map((r) => r.code);
      expect(codes).not.toContain('COLORS_MATCH');
      expect(codes).not.toContain('COLORS_PARTIAL');
    });

    it('gives COLORS_PARTIAL with the shared count when 0 < jaccard < 0.5', () => {
      const result = scoreMatch(lost, found({ colors: ['BLACK', 'BROWN'] }));
      expect(result?.score).toBe(87); // 80 + 20/3
      expect(result?.reasons).toContainEqual({ code: 'COLORS_PARTIAL', params: { shared: 1 } });
    });

    it('gives COLORS_MATCH from jaccard 0.5 upwards', () => {
      const result = scoreMatch(lost, found({ colors: ['BLACK'] }));
      expect(result?.score).toBe(90);
      expect(result?.reasons).toContainEqual({ code: 'COLORS_MATCH', params: { shared: 1 } });
    });
  });

  describe('sex', () => {
    it('gives 5 points and no reason when the found sex is unknown', () => {
      const result = scoreMatch(lost, found({ sex: 'UNKNOWN' }));
      expect(result?.score).toBe(95);
      expect(result?.reasons.map((r) => r.code)).not.toContain('SAME_SEX');
    });

    it('gives 5 points when the lost sex is unknown', () => {
      expect(scoreMatch({ ...lost, sex: 'UNKNOWN' }, found({ sex: 'FEMALE' }))?.score).toBe(95);
    });
  });

  describe('threshold', () => {
    it('returns a result at exactly the threshold (15 distance + 20 time + 5 sex = 40)', () => {
      const km = 30 * (20 / 35); // 35 * (1 − km/30) = 15
      const result = scoreMatch(weakLost, weakFound({ location: northOf(PORTO, km) }));
      expect(result?.score).toBe(MATCH_THRESHOLD);
      expect(result?.reasons.map((r) => r.code)).toEqual(['SAME_SPECIES', 'DISTANCE', 'TIME']);
    });

    it('returns null just under the threshold (14 distance + 20 time + 5 sex = 39)', () => {
      const km = 30 * (21 / 35); // 35 * (1 − km/30) = 14
      expect(scoreMatch(weakLost, weakFound({ location: northOf(PORTO, km) }))).toBeNull();
    });
  });
});
