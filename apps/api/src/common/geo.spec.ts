import {
  ALERT_ZONE_FUZZ_BOUNDS_M,
  POST_LOCATION_FUZZ_BOUNDS_M,
} from '@patudos/shared';
import {
  FUZZ_MAX_M,
  FUZZ_MIN_M,
  fuzzDeterministic,
  fuzzLatLng,
  fuzzPostLocation,
  haversineM,
  metresToKm1,
  metresToWholeKm,
  POST_FUZZ,
  snapToGrid,
} from './geo.js';

/** mulberry32: small seeded PRNG in [0, 1). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PORTO = { lat: 41.1579, lng: -8.6291 };
const LISBOA = { lat: 38.7223, lng: -9.1393 };

describe('fuzzLatLng', () => {
  it('is deterministic for a given rng and never returns the input point', () => {
    const a = fuzzLatLng(PORTO, seeded(42));
    const b = fuzzLatLng(PORTO, seeded(42));
    expect(a).toEqual(b);
    expect(a).not.toEqual(PORTO);
  });

  it('moves the point between 100 and 300 m away', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const out = fuzzLatLng(PORTO, seeded(seed));
      const d = haversineM(PORTO, out);
      expect(d).toBeGreaterThanOrEqual(FUZZ_MIN_M - 0.5);
      expect(d).toBeLessThanOrEqual(FUZZ_MAX_M + 0.5);
    }
  });

  it('covers every direction (not just one quadrant)', () => {
    const quadrants = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const out = fuzzLatLng(PORTO, seeded(seed));
      quadrants.add(
        `${out.lat >= PORTO.lat ? 'N' : 'S'}${out.lng >= PORTO.lng ? 'E' : 'W'}`,
      );
    }
    expect(quadrants.size).toBe(4);
  });

  it('honours the rng extremes', () => {
    const min = fuzzLatLng(PORTO, () => 0);
    expect(haversineM(PORTO, min)).toBeCloseTo(FUZZ_MIN_M, 0);
    const max = fuzzLatLng(PORTO, () => 0.999999);
    expect(haversineM(PORTO, max)).toBeCloseTo(FUZZ_MAX_M, 0);
  });

  it('keeps coordinates in range near the antimeridian and the poles', () => {
    const east = fuzzLatLng({ lat: 0, lng: 179.9999 }, () => 0.25);
    expect(east.lng).toBeGreaterThanOrEqual(-180);
    expect(east.lng).toBeLessThanOrEqual(180);
    const pole = fuzzLatLng({ lat: 89.9999, lng: 0 }, () => 0.999);
    expect(pole.lat).toBeLessThanOrEqual(90);
    expect(pole.lng).toBeGreaterThanOrEqual(-180);
    expect(pole.lng).toBeLessThanOrEqual(180);
  });
});

describe('haversineM / metresToKm1', () => {
  it('measures Porto → Lisboa at roughly 274 km', () => {
    const km = haversineM(PORTO, LISBOA) / 1000;
    expect(km).toBeGreaterThan(270);
    expect(km).toBeLessThan(276);
  });

  it('rounds to one decimal km', () => {
    expect(metresToKm1(0)).toBe(0);
    expect(metresToKm1(149)).toBe(0.1);
    expect(metresToKm1(250)).toBe(0.3);
    expect(metresToKm1(273_960)).toBe(274);
  });
});

describe('fuzzDeterministic', () => {
  const latStep = 100 / 111_320;
  const lngStep = (lat: number) =>
    100 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const isMultiple = (value: number, step: number) =>
    Math.abs(value / step - Math.round(value / step)) < 1e-9;

  it('returns the same point for the same input and seed', () => {
    const a = fuzzDeterministic(PORTO, 'alert-1');
    const b = fuzzDeterministic(PORTO, 'alert-1');
    expect(a).toEqual(b);
    expect(a).not.toEqual(PORTO);
  });

  it('gives different seeds different points', () => {
    const outs = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const out = fuzzDeterministic(PORTO, `seed-${i}`);
      outs.add(`${out.lat},${out.lng}`);
    }
    expect(outs.size).toBeGreaterThan(10);
  });

  it('lands 100–350 m away for 500 seeds (150–250 m offset plus grid snapping)', () => {
    for (let i = 0; i < 500; i++) {
      const d = haversineM(PORTO, fuzzDeterministic(PORTO, `seed-${i}`));
      expect(d).toBeGreaterThanOrEqual(100);
      expect(d).toBeLessThanOrEqual(350);
    }
  });

  it('snaps latitude and longitude to integer multiples of the grid step', () => {
    for (let i = 0; i < 100; i++) {
      const out = fuzzDeterministic(LISBOA, `seed-${i}`);
      expect(isMultiple(out.lat, latStep)).toBe(true);
      expect(isMultiple(out.lng, lngStep(out.lat))).toBe(true);
    }
  });

  it('honours custom options', () => {
    const out = fuzzDeterministic(PORTO, 'custom', {
      minM: 1000,
      maxM: 1000,
      gridM: 1,
    });
    expect(haversineM(PORTO, out)).toBeGreaterThan(995);
    expect(haversineM(PORTO, out)).toBeLessThan(1005);
  });
});

describe('metresToWholeKm', () => {
  it('rounds to whole km and never reports less than 1 km', () => {
    expect(metresToWholeKm(0)).toBe(1);
    expect(metresToWholeKm(320)).toBe(1);
    expect(metresToWholeKm(1499)).toBe(1);
    expect(metresToWholeKm(1500)).toBe(2);
    expect(metresToWholeKm(2240)).toBe(2);
    expect(metresToWholeKm(273_960)).toBe(274);
  });
});

describe('fuzzPostLocation', () => {
  const SECRET = 'test-geo-fuzz-secret';
  const AUTHORS = Array.from({ length: 20 }, (_, i) => `author-${i}`);
  const metre = 1 / 111_320;
  const cellOf = (p: { lat: number; lng: number }) => {
    const c = snapToGrid(p, POST_FUZZ.cellM);
    return `${c.lat},${c.lng}`;
  };

  it('gives every point of the same 500 m cell the same output for one author', () => {
    const centre = snapToGrid(PORTO, POST_FUZZ.cellM);
    const rng = seeded(3);
    const outs = new Set<string>();
    for (let i = 0; i < 50; i++) {
      // GPS jitter of up to ±100 m around a point well inside the cell.
      const p = {
        lat: centre.lat + (rng() - 0.5) * 200 * metre,
        lng: centre.lng + (rng() - 0.5) * 200 * metre,
      };
      expect(cellOf(p)).toBe(cellOf(centre));
      const out = fuzzPostLocation(p, 'author-1', SECRET);
      outs.add(`${out.lat},${out.lng}`);
    }
    expect(outs.size).toBe(1);
  });

  it('never lands closer than 150 m (nor further than ~1.1 km), wherever the point is in its cell', () => {
    const rng = seeded(7);
    let min = Infinity;
    for (let i = 0; i < 5000; i++) {
      const p = {
        lat: PORTO.lat + (rng() - 0.5) * 0.2,
        lng: PORTO.lng + (rng() - 0.5) * 0.2,
      };
      const d = haversineM(
        p,
        fuzzPostLocation(p, AUTHORS[i % AUTHORS.length]!, SECRET),
      );
      min = Math.min(min, d);
      expect(d).toBeLessThanOrEqual(1110);
    }
    expect(min).toBeGreaterThanOrEqual(150);
  });

  it('still keeps 150 m from a point at the very corner of its cell, for every bearing', () => {
    const centre = snapToGrid(LISBOA, POST_FUZZ.cellM);
    const half = POST_FUZZ.cellM / 2 - 0.5;
    const lngMetre = metre / Math.cos((centre.lat * Math.PI) / 180);
    for (const [sy, sx] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const corner = {
        lat: centre.lat + sy * half * metre,
        lng: centre.lng + sx * half * lngMetre,
      };
      expect(cellOf(corner)).toBe(cellOf(centre));
      for (let i = 0; i < 200; i++) {
        const d = haversineM(
          corner,
          fuzzPostLocation(corner, `corner-${i}`, SECRET),
        );
        expect(d).toBeGreaterThanOrEqual(150);
      }
    }
  });

  it('measures the offset from the cell centre, with no second snap (5 decimals)', () => {
    for (const author of AUTHORS) {
      const out = fuzzPostLocation(PORTO, author, SECRET);
      const d = haversineM(snapToGrid(PORTO, POST_FUZZ.cellM), out);
      expect(d).toBeGreaterThanOrEqual(POST_FUZZ.minM - 2);
      expect(d).toBeLessThanOrEqual(POST_FUZZ.maxM + 2);
      expect(Math.round(out.lat * 1e5) / 1e5).toBe(out.lat);
      expect(Math.round(out.lng * 1e5) / 1e5).toBe(out.lng);
    }
  });

  it('gives different authors different points (fixed set of 20 authors)', () => {
    const outs = new Set(
      AUTHORS.map((a) => {
        const out = fuzzPostLocation(PORTO, a, SECRET);
        return `${out.lat},${out.lng}`;
      }),
    );
    expect(outs.size).toBe(AUTHORS.length);
  });

  it('depends on the secret', () => {
    expect(fuzzPostLocation(PORTO, 'author-1', SECRET)).not.toEqual(
      fuzzPostLocation(PORTO, 'author-1', 'another-secret-value'),
    );
  });

  it('uses a different offset per cell, so one known place does not reveal the others', () => {
    // Same author, two cells ~5 km apart: the offset vectors differ.
    const far = { lat: PORTO.lat + 0.045, lng: PORTO.lng };
    const a = fuzzPostLocation(PORTO, 'author-1', SECRET);
    const b = fuzzPostLocation(far, 'author-1', SECRET);
    const cA = snapToGrid(PORTO, POST_FUZZ.cellM);
    const cB = snapToGrid(far, POST_FUZZ.cellM);
    const dA = { lat: a.lat - cA.lat, lng: a.lng - cA.lng };
    const dB = { lat: b.lat - cB.lat, lng: b.lng - cB.lng };
    expect(
      Math.abs(dA.lat - dB.lat) + Math.abs(dA.lng - dB.lng),
    ).toBeGreaterThan(0.0005);
  });

  it('jitter across a cell border gives at most one point per cell, never the real one', () => {
    // Home right next to a cell corner: GPS fixes spread over up to four cells.
    const centre = snapToGrid(PORTO, POST_FUZZ.cellM);
    const lngMetre = metre / Math.cos((centre.lat * Math.PI) / 180);
    const home = {
      lat: centre.lat + 240 * metre,
      lng: centre.lng + 240 * lngMetre,
    };
    const rng = seeded(11);
    const outs = new Map<string, string>();
    for (let i = 0; i < 100; i++) {
      const p = {
        lat: home.lat + (rng() - 0.5) * 120 * metre,
        lng: home.lng + (rng() - 0.5) * 120 * lngMetre,
      };
      const out = fuzzPostLocation(p, 'author-1', SECRET);
      const key = `${out.lat},${out.lng}`;
      const cell = cellOf(p);
      expect(outs.get(cell) ?? key).toBe(key);
      outs.set(cell, key);
      expect(haversineM(p, out)).toBeGreaterThanOrEqual(150);
    }
    expect(outs.size).toBeLessThanOrEqual(4);
  });
});

// The privacy policy states these bounds (decision 223): the real point → stored point distance
// must stay inside them for any input, not only at a cell centre.
describe('fuzz bounds stated in the privacy policy', () => {
  const rng = seeded(223);
  const randomPoints = Array.from({ length: 400 }, () => ({
    lat: 36.9 + rng() * 5.3,
    lng: -9.5 + rng() * 3.3,
  }));

  it('keeps posts between POST_LOCATION_FUZZ_BOUNDS_M of the real point', () => {
    let min = Infinity;
    let max = 0;
    randomPoints.forEach((p, i) => {
      const d = haversineM(p, fuzzPostLocation(p, `author-${i}`, 'secret'));
      min = Math.min(min, d);
      max = Math.max(max, d);
    });
    expect(min).toBeGreaterThanOrEqual(POST_LOCATION_FUZZ_BOUNDS_M.min - 2);
    expect(max).toBeLessThanOrEqual(POST_LOCATION_FUZZ_BOUNDS_M.max + 2);
    // The bound is not loose: a post can really land ~200 m from home.
    expect(min).toBeLessThan(POST_LOCATION_FUZZ_BOUNDS_M.min + 150);
  });

  it('keeps the alert zone between ALERT_ZONE_FUZZ_BOUNDS_M of the real point', () => {
    randomPoints.forEach((p, i) => {
      const d = haversineM(p, fuzzDeterministic(p, `zone-${i}`));
      expect(d).toBeGreaterThanOrEqual(ALERT_ZONE_FUZZ_BOUNDS_M.min - 2);
      expect(d).toBeLessThanOrEqual(ALERT_ZONE_FUZZ_BOUNDS_M.max + 2);
    });
  });
});
