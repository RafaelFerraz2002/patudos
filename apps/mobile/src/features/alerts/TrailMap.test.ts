import { type Sighting } from '@patudos/shared';
import { shouldFit, trailPoints } from './TrailMap';

describe('shouldFit', () => {
  it('waits for the map to be ready', () => {
    expect(shouldFit(false, 0, 3)).toBe(false);
    expect(shouldFit(true, 0, 3)).toBe(true);
  });

  it('never fits a lone last-seen point (sightings still loading or none)', () => {
    expect(shouldFit(true, 0, 1)).toBe(false);
  });

  it('fits once when the sightings first arrive, and again only when the trail grows', () => {
    expect(shouldFit(true, 0, 3)).toBe(true);
    expect(shouldFit(true, 3, 3)).toBe(false);
    expect(shouldFit(true, 3, 4)).toBe(true);
  });
});

describe('trailPoints', () => {
  it('orders the last-seen spot and the sightings by time', () => {
    const sighting = (id: string, seenAt: string, lat: number) =>
      ({ id, seenAt, location: { lat, lng: -8.6 } }) as Sighting;
    const points = trailPoints({ lat: 41.1, lng: -8.6 }, '2026-09-26T10:00:00.000Z', [
      sighting('b', '2026-09-26T12:00:00.000Z', 41.3),
      sighting('a', '2026-09-26T09:00:00.000Z', 41.0),
    ]);
    expect(points.map((p) => p.location.lat)).toEqual([41.0, 41.1, 41.3]);
  });
});
