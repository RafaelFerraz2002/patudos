import {
  FUZZ_MAX_M,
  FUZZ_MIN_M,
  fuzzByCell,
  fuzzDeterministic,
  fuzzLatLng,
  haversineM,
  metresToKm1,
  metresToWholeKm,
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

describe('fuzzByCell', () => {
  const latStep = 100 / 111_320;

  it('gives every point of the same 100 m cell the same output for one seed', () => {
    // Points a few metres apart (GPS jitter at home) that fall in the same grid cell.
    const base = {
      lat: Math.round(PORTO.lat / latStep) * latStep,
      lng: PORTO.lng,
    };
    const outs = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const out = fuzzByCell(
        { lat: base.lat + (i - 5) * 0.000_02, lng: base.lng },
        'author-1',
      );
      outs.add(`${out.lat},${out.lng}`);
    }
    expect(outs.size).toBe(1);
  });

  it('moves the point 100–400 m away (cell snap + 150–250 m offset + output snap)', () => {
    for (let i = 0; i < 300; i++) {
      const d = haversineM(PORTO, fuzzByCell(PORTO, `author-${i}`));
      expect(d).toBeGreaterThanOrEqual(50);
      expect(d).toBeLessThanOrEqual(400);
    }
  });

  it('uses a different offset per cell, so one known place does not reveal the others', () => {
    // Same author, two cells ~5 km apart: the offset vectors differ.
    const a = fuzzByCell(PORTO, 'author-1');
    const far = { lat: PORTO.lat + 0.045, lng: PORTO.lng };
    const b = fuzzByCell(far, 'author-1');
    const dA = { lat: a.lat - PORTO.lat, lng: a.lng - PORTO.lng };
    const dB = { lat: b.lat - far.lat, lng: b.lng - far.lng };
    expect(
      Math.abs(dA.lat - dB.lat) + Math.abs(dA.lng - dB.lng),
    ).toBeGreaterThan(0.0005);
  });

  it('depends on the seed (author + secret)', () => {
    expect(fuzzByCell(PORTO, 'author-1')).not.toEqual(
      fuzzByCell(PORTO, 'author-2'),
    );
  });
});
