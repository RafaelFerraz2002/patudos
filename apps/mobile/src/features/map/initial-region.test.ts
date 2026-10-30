import { palettes } from '@/theme';
import { initialMapRegion, zoneRegion } from './initial-region';
import { typeColor } from './type-color';

const zone = {
  location: { lat: 41.1579, lng: -8.6291 },
  radiusM: 5000,
  enabled: true,
  updatedAt: '2026-10-01T00:00:00.000Z',
};
const last = { latitude: 38.72, longitude: -9.14, latitudeDelta: 0.2, longitudeDelta: 0.2 };

describe('initialMapRegion (DES-11)', () => {
  it('the alert zone wins: centred on it, wide enough to show the whole radius', () => {
    const region = initialMapRegion({ zone, lastRegion: last });
    expect(region).toEqual(zoneRegion(zone));
    expect(region?.latitude).toBe(41.1579);
    // 5 km radius → the 10 km circle fits with a margin, but never past the API's 2°.
    expect(region!.latitudeDelta).toBeGreaterThan(0.09);
    expect(region!.latitudeDelta).toBeLessThanOrEqual(2);
  });

  it('a small zone still opens at ~city level (0.1°)', () => {
    expect(zoneRegion({ ...zone, radiusM: 500 }).latitudeDelta).toBe(0.1);
  });

  it('no zone: the last region viewed on this phone', () => {
    expect(initialMapRegion({ zone: null, lastRegion: last })).toEqual(last);
  });

  it('neither: null (the caller falls back to the whole country)', () => {
    expect(initialMapRegion({ zone: null, lastRegion: null })).toBeNull();
  });
});

describe('typeColor', () => {
  it('missing animals are red on the map too, like the cards and the web', () => {
    expect(typeColor('ALERT', palettes.light)).toBe(palettes.light.danger);
    expect(typeColor('FOUND', palettes.light)).toBe(palettes.light.success);
  });
});
