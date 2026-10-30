import { type MapItem } from '@patudos/shared';
import { buildIndex, clustersFor, mapItemRoute } from './clusters';

const item = (i: number, overrides: Partial<MapItem> = {}): MapItem => ({
  type: 'ALERT',
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  // ~170 m apart: one blob when zoomed out, separate markers at street level.
  lat: 41.15,
  lng: -8.61 + i * 0.002,
  species: 'DOG',
  orgKind: null,
  slug: null,
  title: `Animal ${i}`,
  thumb: null,
  at: '2026-09-26T10:00:00.000Z',
  alertId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  ...overrides,
});

const items = Array.from({ length: 10 }, (_, i) => item(i));
const world: [number, number, number, number] = [-180, -85, 180, 85];

describe('clustersFor', () => {
  it('groups 10 nearby points into one cluster when zoomed out', () => {
    const result = clustersFor(buildIndex(items), world, 5);
    expect(result).toHaveLength(1);
    const [cluster] = result;
    expect(cluster).toMatchObject({ kind: 'cluster', count: 10 });
    if (cluster?.kind !== 'cluster') throw new Error('expected a cluster');
    expect(cluster.lat).toBeCloseTo(41.15, 2);
    expect(cluster.lng).toBeCloseTo(-8.601, 2);
  });

  it('gives an expansion zoom deeper than the current one', () => {
    const index = buildIndex(items);
    const [cluster] = clustersFor(index, world, 5);
    if (cluster?.kind !== 'cluster') throw new Error('expected a cluster');
    expect(cluster.expansionZoom).toBeGreaterThan(5);
    expect(cluster.expansionZoom).toBeLessThanOrEqual(17);
  });

  it('shows every point as its own marker at zoom 16', () => {
    const result = clustersFor(buildIndex(items), world, 16);
    expect(result).toHaveLength(10);
    expect(result.every((c) => c.kind === 'point')).toBe(true);
    expect(result.map((c) => (c.kind === 'point' ? c.item.id : null)).sort()).toEqual(
      items.map((i) => i.id).sort(),
    );
  });

  it('only returns what is inside the bounds', () => {
    const far = item(99, { lat: 38.72, lng: -9.14 });
    const result = clustersFor(buildIndex([...items, far]), [-9.2, 38.7, -9.1, 38.8], 16);
    expect(result).toEqual([{ kind: 'point', item: far }]);
  });

  it('handles an empty list', () => {
    expect(clustersFor(buildIndex([]), world, 10)).toEqual([]);
  });
});

describe('mapItemRoute', () => {
  it('opens the alert for alerts and for sightings (their alert)', () => {
    expect(mapItemRoute(item(1))).toBe(`/alerts/${item(1).id}`);
    const sighting = item(2, { type: 'SIGHTING', alertId: item(7).id });
    expect(mapItemRoute(sighting)).toBe(`/alerts/${item(7).id}`);
  });

  it('opens the found report for found animals', () => {
    expect(mapItemRoute(item(3, { type: 'FOUND', alertId: null }))).toBe(`/found/${item(3).id}`);
  });

  it('opens the profile for organizations', () => {
    const org = item(5, {
      type: 'ORG',
      species: null,
      alertId: null,
      orgKind: 'VET',
      slug: 'clinica-veterinaria-exemplo-lisboa',
    });
    expect(mapItemRoute(org)).toBe('/organizations/clinica-veterinaria-exemplo-lisboa');
    expect(mapItemRoute({ ...org, slug: null })).toBeNull();
  });

  it('returns null for a sighting without its alert', () => {
    expect(mapItemRoute(item(4, { type: 'SIGHTING', alertId: null }))).toBeNull();
  });
});
