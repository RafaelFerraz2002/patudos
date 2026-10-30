import { type ParsedPlace } from './osm-parser.js';
import { planImport, regionOf, summarize } from './import-plan.js';

const place = (
  lat: number,
  lng: number,
  kind: ParsedPlace['kind'] = 'VET',
): ParsedPlace => ({
  osmType: 'NODE',
  osmId: 1n,
  kind,
  name: 'Exemplo',
  addressText: null,
  location: { lat, lng },
  phone: null,
  website: null,
  openingHours: null,
});

describe('planImport (R8)', () => {
  const rows = (n: number) => Array.from({ length: n }, () => place(41, -8));

  it('accepts a first import and one that keeps at least 70% of the current rows', () => {
    expect(planImport(0, rows(10), { allowShrink: false })).toEqual({
      ok: true,
    });
    expect(planImport(100, rows(70), { allowShrink: false })).toEqual({
      ok: true,
    });
    expect(planImport(100, rows(150), { allowShrink: false })).toEqual({
      ok: true,
    });
  });

  it('refuses to shrink below 70% unless allowed', () => {
    const refused = planImport(100, rows(69), { allowShrink: false });
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/69.*100.*--allow-shrink/);
    expect(planImport(100, rows(69), { allowShrink: true })).toEqual({
      ok: true,
    });
  });

  it('never writes an empty import, even with --allow-shrink', () => {
    expect(planImport(0, [], { allowShrink: true }).ok).toBe(false);
    expect(planImport(50, [], { allowShrink: true }).ok).toBe(false);
  });
});

describe('regionOf / summarize', () => {
  it('tells the mainland, Madeira and the Azores apart', () => {
    expect(regionOf({ lat: 41.15, lng: -8.61 })).toBe('mainland');
    expect(regionOf({ lat: 37.02, lng: -7.93 })).toBe('mainland');
    expect(regionOf({ lat: 32.65, lng: -16.91 })).toBe('madeira');
    expect(regionOf({ lat: 33.06, lng: -16.34 })).toBe('madeira');
    expect(regionOf({ lat: 37.74, lng: -25.67 })).toBe('azores');
    expect(regionOf({ lat: 39.45, lng: -31.13 })).toBe('azores');
  });

  it('counts by kind and by region', () => {
    expect(
      summarize([
        place(41, -8),
        place(41, -8, 'SHELTER'),
        place(32.7, -16.9, 'KENNEL'),
        place(37.7, -25.7),
      ]),
    ).toEqual({
      total: 4,
      byKind: { VET: 2, SHELTER: 1, KENNEL: 1 },
      byRegion: { mainland: 2, madeira: 1, azores: 1 },
    });
  });
});
