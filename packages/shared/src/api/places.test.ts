import { describe, expect, it } from 'vitest';
import { ORGANIZATION_KINDS, PLACE_KINDS } from '../enums.js';
import {
  nearbyPlacePageSchema,
  nearbyPlaceSchema,
  nearbyPlacesQuerySchema,
  ORG_KIND_TO_PLACE_KIND,
  PLACES_LIMIT,
  PLACES_RADIUS_KM,
  orgHidesOsmPlace,
} from './places.js';

const variant = { url: 'https://cdn.example.org/a.webp', width: 160, height: 160 };
const logo = {
  id: '00000000-0000-4000-8000-000000000010',
  thumb: variant,
  medium: variant,
  large: variant,
};

const osm = {
  id: '00000000-0000-4000-8000-000000000001',
  source: 'OSM',
  kind: 'VET',
  name: 'Clínica Exemplo',
  addressText: null,
  location: { lat: 41.15, lng: -8.61 },
  phone: null,
  website: null,
  openingHours: null,
  distanceKm: 1.2,
  org: null,
} as const;

const org = {
  ...osm,
  id: '00000000-0000-4000-8000-000000000002',
  source: 'ORG',
  kind: 'SHELTER',
  addressText: 'Rua do Exemplo, 1, Porto',
  phone: '+351200000001',
  org: {
    id: '00000000-0000-4000-8000-000000000002',
    publicSlug: 'associacao-exemplo',
    kind: 'ASSOCIATION',
    name: 'Associação Exemplo',
    logo,
    verified: true,
  },
} as const;

describe('ORG_KIND_TO_PLACE_KIND', () => {
  it('maps every organization kind to a place kind', () => {
    for (const kind of ORGANIZATION_KINDS) {
      expect(PLACE_KINDS).toContain(ORG_KIND_TO_PLACE_KIND[kind]);
    }
    expect(Object.keys(ORG_KIND_TO_PLACE_KIND).sort()).toEqual([...ORGANIZATION_KINDS].sort());
  });

  it('counts associations as shelters and municipal kennels as kennels', () => {
    expect(ORG_KIND_TO_PLACE_KIND.ASSOCIATION).toBe('SHELTER');
    expect(ORG_KIND_TO_PLACE_KIND.MUNICIPAL_KENNEL).toBe('KENNEL');
    expect(ORG_KIND_TO_PLACE_KIND.VET).toBe('VET');
    expect(ORG_KIND_TO_PLACE_KIND.SHELTER).toBe('SHELTER');
  });
});

describe('orgHidesOsmPlace', () => {
  it('a vet only by a vet; a shelter by a shelter or a kennel; a kennel only by a kennel', () => {
    expect(orgHidesOsmPlace('VET', 'VET')).toBe(true);
    expect(orgHidesOsmPlace('SHELTER', 'VET')).toBe(false);
    expect(orgHidesOsmPlace('SHELTER', 'SHELTER')).toBe(true);
    expect(orgHidesOsmPlace('KENNEL', 'SHELTER')).toBe(true);
    expect(orgHidesOsmPlace('KENNEL', 'KENNEL')).toBe(true);
    // An association (mapped SHELTER) next to the municipal kennel never hides it.
    expect(orgHidesOsmPlace('SHELTER', 'KENNEL')).toBe(false);
    expect(orgHidesOsmPlace('VET', 'KENNEL')).toBe(false);
  });
});

describe('nearbyPlacesQuerySchema', () => {
  it('coerces the query string and applies the defaults', () => {
    expect(nearbyPlacesQuerySchema.parse({ lat: '41.1', lng: '-8.6' })).toEqual({
      lat: 41.1,
      lng: -8.6,
      radiusKm: PLACES_RADIUS_KM.default,
      limit: PLACES_LIMIT.default,
    });
  });

  it('refuses out-of-range coordinates, a decimal or too large radius, a large limit and unknown kinds', () => {
    const base = { lat: 41, lng: -8 };
    for (const bad of [
      { lat: 91, lng: -8 },
      { lat: 41 },
      { ...base, radiusKm: 51 },
      { ...base, radiusKm: 1.5 },
      { ...base, radiusKm: 0 },
      { ...base, limit: PLACES_LIMIT.max + 1 },
      { ...base, kind: 'ZOO' },
    ]) {
      expect(nearbyPlacesQuerySchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
    expect(nearbyPlacesQuerySchema.parse({ ...base, kind: 'KENNEL' }).kind).toBe('KENNEL');
  });
});

describe('nearbyPlaceSchema', () => {
  it('accepts an OSM place without org and an ORG item with its reference', () => {
    expect(nearbyPlaceSchema.parse(osm)).toEqual(osm);
    expect(nearbyPlaceSchema.parse(org)).toEqual(org);
    expect(nearbyPlacePageSchema.parse({ items: [org, osm], nextCursor: null }).items).toHaveLength(
      2,
    );
  });

  it('requires org exactly on ORG items', () => {
    expect(nearbyPlaceSchema.safeParse({ ...org, org: null }).success).toBe(false);
    expect(nearbyPlaceSchema.safeParse({ ...osm, org: org.org }).success).toBe(false);
  });

  it('requires the address and phone of an organization', () => {
    expect(nearbyPlaceSchema.safeParse({ ...org, phone: null }).success).toBe(false);
    expect(nearbyPlaceSchema.safeParse({ ...org, addressText: null }).success).toBe(false);
  });

  it('only accepts verified organization references', () => {
    expect(
      nearbyPlaceSchema.safeParse({ ...org, org: { ...org.org, verified: false } }).success,
    ).toBe(false);
  });

  it('strips import details and private organization fields', () => {
    const parsed = nearbyPlaceSchema.parse({
      ...org,
      osmId: '123',
      userId: 'x',
      org: { ...org.org, nif: '123456789', verificationStatus: 'VERIFIED' },
    });
    expect(parsed).not.toHaveProperty('osmId');
    expect(parsed).not.toHaveProperty('userId');
    expect(parsed.org).not.toHaveProperty('nif');
    expect(parsed.org).not.toHaveProperty('verificationStatus');
  });
});
