import {
  regionSpanTooLarge,
  regionToBbox,
  regionToBounds,
  regionToZoom,
  zoomToDelta,
} from './bbox';

const porto = { latitude: 41.1579, longitude: -8.6291, latitudeDelta: 0.1, longitudeDelta: 0.2 };

describe('regionToBbox', () => {
  it('returns "minLng,minLat,maxLng,maxLat" rounded outwards to 3 decimals', () => {
    expect(regionToBbox(porto)).toBe('-8.730,41.107,-8.529,41.208');
  });

  it('gives the same key for tiny pans (jitter below the rounding)', () => {
    const nudged = {
      ...porto,
      latitude: porto.latitude + 0.00001,
      longitude: porto.longitude + 0.00001,
    };
    expect(regionToBbox(nudged)).toBe(regionToBbox(porto));
  });

  it('clamps to valid coordinates', () => {
    expect(
      regionToBbox({ latitude: 89.5, longitude: 179.5, latitudeDelta: 2, longitudeDelta: 2 }),
    ).toBe('178.500,88.500,180.000,90.000');
  });

  it('exposes the numeric bounds for clustering', () => {
    expect(regionToBounds(porto)).toEqual([-8.73, 41.107, -8.529, 41.208]);
  });
});

describe('regionSpanTooLarge', () => {
  it('is false for a city-sized region', () => {
    expect(regionSpanTooLarge(porto)).toBe(false);
    expect(regionSpanTooLarge({ ...porto, latitudeDelta: 1.9, longitudeDelta: 1.9 })).toBe(false);
  });

  it('is true when either axis spans more than 2°', () => {
    expect(regionSpanTooLarge({ ...porto, latitudeDelta: 2.1 })).toBe(true);
    expect(regionSpanTooLarge({ ...porto, longitudeDelta: 6 })).toBe(true);
  });

  it('is true when outward rounding would push the request past the API limit', () => {
    expect(regionSpanTooLarge({ ...porto, longitudeDelta: 1.9995 })).toBe(true);
  });
});

describe('regionToZoom / zoomToDelta', () => {
  it('maps the longitude span and the map width to a web-mercator zoom', () => {
    expect(regionToZoom({ ...porto, longitudeDelta: 360 }, 256)).toBe(0);
    expect(regionToZoom({ ...porto, longitudeDelta: 360 }, 512)).toBe(1);
    expect(regionToZoom({ ...porto, longitudeDelta: 0.01 }, 400)).toBe(16);
  });

  it('stays within 0–20', () => {
    expect(regionToZoom({ ...porto, longitudeDelta: 1e-9 }, 400)).toBe(20);
    expect(regionToZoom({ ...porto, longitudeDelta: 720 }, 100)).toBe(0);
  });

  it('inverts regionToZoom', () => {
    const delta = zoomToDelta(12, 400);
    expect(regionToZoom({ ...porto, longitudeDelta: delta }, 400)).toBe(12);
  });
});
