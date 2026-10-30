import type { NearbyPlace } from '@patudos/shared';
import { describe, expect, it } from 'vitest';
import {
  directionsHref,
  formatDistanceKm,
  formatPhone,
  hasOsmPlaces,
  oneLineHours,
  placeKindLabel,
  roundCoord,
  telHref,
} from './place-format';

/** Intl uses non-breaking spaces; compare with plain spaces. */
const plain = (s: string) => s.replace(/[  ]/g, ' ');

const osm: NearbyPlace = {
  id: '11111111-1111-4111-8111-111111111111',
  source: 'OSM',
  kind: 'KENNEL',
  name: 'Centro de Recolha Oficial de Exemplo',
  addressText: null,
  location: { lat: 38.8, lng: -9.17 },
  phone: null,
  website: null,
  openingHours: null,
  distanceKm: 9,
  org: null,
};

const org: NearbyPlace = {
  ...osm,
  id: '22222222-2222-4222-8222-222222222222',
  source: 'ORG',
  kind: 'SHELTER',
  name: 'Associação Patas de Exemplo',
  addressText: 'Rua do Exemplo, 100, 4000-000 Porto',
  phone: '+351200000001',
  org: {
    id: '33333333-3333-4333-8333-333333333333',
    publicSlug: 'associacao-patas-de-exemplo',
    name: 'Associação Patas de Exemplo',
    kind: 'ASSOCIATION',
    logo: null,
    verified: true,
  },
};

describe('roundCoord', () => {
  it('keeps three decimals (~110 m)', () => {
    expect(roundCoord(41.157_949_9)).toBe(41.158);
    expect(roundCoord(-8.629_149)).toBe(-8.629);
    expect(roundCoord(-8.6295)).toBe(-8.629);
  });

  it('leaves whole and short values alone', () => {
    expect(roundCoord(0)).toBe(0);
    expect(roundCoord(41.1)).toBe(41.1);
  });
});

describe('formatDistanceKm', () => {
  it('uses a decimal comma and one decimal', () => {
    expect(plain(formatDistanceKm(1.2))).toBe('1,2 km');
    expect(plain(formatDistanceKm(0.3))).toBe('0,3 km');
  });

  it('drops a trailing zero', () => {
    expect(plain(formatDistanceKm(9))).toBe('9 km');
    expect(plain(formatDistanceKm(47.06))).toBe('47,1 km');
  });
});

describe('directionsHref', () => {
  it('opens OpenStreetMap directions to the point', () => {
    expect(directionsHref({ lat: 41.1525, lng: -8.6183 })).toBe(
      'https://www.openstreetmap.org/directions?to=41.1525,-8.6183',
    );
  });
});

describe('telHref / formatPhone', () => {
  it('strips spaces in the tel: link', () => {
    expect(telHref('+351 200 000 101')).toBe('tel:+351200000101');
  });

  it('groups Portuguese numbers and leaves others as stored', () => {
    expect(formatPhone('+351200000101')).toBe('+351 200 000 101');
    expect(formatPhone('+34912345678')).toBe('+34912345678');
  });
});

describe('oneLineHours', () => {
  it('joins the non-blank lines of free-text hours', () => {
    expect(oneLineHours('Segunda a sexta: 10h–18h\n\n  Sábado: 10h–13h  ')).toBe(
      'Segunda a sexta: 10h–18h · Sábado: 10h–13h',
    );
  });

  it('keeps an OSM opening_hours value as tagged', () => {
    expect(oneLineHours('Mo-Fr 09:00-19:00; Sa 09:00-13:00')).toBe(
      'Mo-Fr 09:00-19:00; Sa 09:00-13:00',
    );
  });

  it('is null without hours', () => {
    expect(oneLineHours(null)).toBeNull();
    expect(oneLineHours(' \n ')).toBeNull();
  });
});

describe('placeKindLabel', () => {
  it("shows an organization's own kind and a place's kind otherwise", () => {
    expect(placeKindLabel(org)).toBe('Associação');
    expect(placeKindLabel(osm)).toBe('Canil municipal');
  });
});

describe('hasOsmPlaces', () => {
  it('is true only when at least one item comes from OpenStreetMap (ODbL attribution)', () => {
    expect(hasOsmPlaces([org, osm])).toBe(true);
    expect(hasOsmPlaces([org])).toBe(false);
    expect(hasOsmPlaces([])).toBe(false);
  });
});
