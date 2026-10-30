import type { NearbyPlace } from '@patudos/shared';
import { describe, expect, it } from 'vitest';
import {
  directionsHref,
  formatDistanceKm,
  formatPhone,
  placeHours,
  placeKindLabel,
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
  it('hands off to the maps app with the point as the destination', () => {
    expect(directionsHref({ lat: 41.1525, lng: -8.6183 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=41.1525,-8.6183',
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

describe('placeHours', () => {
  it("joins an organization's lines and puts OSM hours in pt-PT words", () => {
    expect(
      placeHours({
        source: 'ORG',
        openingHours: 'Segunda a sexta: 10h–18h\n\n  Sábado: 10h–13h  ',
      }),
    ).toBe('Segunda a sexta: 10h–18h · Sábado: 10h–13h');
    expect(placeHours({ source: 'OSM', openingHours: 'Mo-Fr 09:00-19:00; Sa 09:00-13:00' })).toBe(
      'Seg–Sex 09:00–19:00 · Sáb 09:00–13:00',
    );
    expect(placeHours({ source: 'OSM', openingHours: 'Mo-Su 00:00-24:00' })).toBe(
      'Aberto 24 horas',
    );
  });

  it('is null without hours or for OSM syntax it cannot translate', () => {
    expect(placeHours({ source: 'ORG', openingHours: null })).toBeNull();
    expect(placeHours({ source: 'ORG', openingHours: ' \n ' })).toBeNull();
    expect(placeHours({ source: 'OSM', openingHours: 'sunrise-sunset' })).toBeNull();
  });
});

describe('placeKindLabel', () => {
  it("shows an organization's own kind and a place's kind otherwise", () => {
    expect(placeKindLabel(org)).toBe('Associação');
    expect(placeKindLabel(osm)).toBe('Canil municipal');
  });
});
