import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  formatAddress,
  isPetShelter,
  parseOverpass,
  parsePhone,
  placeKindOf,
} from './osm-parser.js';

const fixture: unknown = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL('./__fixtures__/overpass-sample.json', import.meta.url),
    ),
    'utf8',
  ),
);

describe('parseOverpass (hand-written fixture)', () => {
  const excluded = [{ osmType: 'NODE' as const, osmId: 8008n }];
  const { rows, skipped } = parseOverpass(fixture, { excluded });
  const byId = new Map(rows.map((r) => [`${r.osmType}/${r.osmId}`, r]));

  it('keeps named places with a point once, and counts what it skipped', () => {
    expect([...byId.keys()]).toEqual([
      'NODE/1001',
      'WAY/2002',
      'RELATION/3003',
      'NODE/4004',
      'NODE/5005',
      'NODE/9009',
      'NODE/11011',
    ]);
    expect(skipped).toEqual({
      unnamed: 1,
      noPoint: 1,
      duplicate: 1,
      excluded: 1,
      unknownKind: 0,
      notPets: 1,
    });
  });

  it('a node: trimmed name, its point, address, the first valid phone, site and hours', () => {
    expect(byId.get('NODE/1001')).toEqual({
      osmType: 'NODE',
      osmId: 1001n,
      kind: 'VET',
      name: 'Clínica Veterinária Inventada',
      addressText: 'Rua Inventada, 12, 4000-001 Porto',
      location: { lat: 41.1579, lng: -8.6291 },
      phone: '+351220000001',
      website: 'https://example.org/vet',
      openingHours: 'Mo-Fr 09:00-19:00; Sa 09:00-13:00',
    });
  });

  it('a way uses its center, addr:full, contact:phone (9 digits → +351) and contact:website', () => {
    expect(byId.get('WAY/2002')).toMatchObject({
      kind: 'VET',
      location: { lat: 38.7223, lng: -9.1393 },
      addressText: 'Avenida do Exemplo 300, 1000-001 Lisboa',
      phone: '+351213000003',
      website: 'http://example.org/hospital',
      openingHours: null,
    });
  });

  it('a relation shelter: locality-only address, ftp site dropped', () => {
    expect(byId.get('RELATION/3003')).toMatchObject({
      kind: 'SHELTER',
      addressText: 'Funchal',
      website: null,
      phone: null,
    });
  });

  it('municipal kennels by name or by operator:type; other shelters stay SHELTER', () => {
    expect(byId.get('NODE/4004')).toMatchObject({
      kind: 'KENNEL',
      addressText: 'Travessa do Exemplo',
      phone: '+351255000004',
    });
    expect(byId.get('NODE/5005')).toMatchObject({
      kind: 'KENNEL',
      addressText: '9500-001 Ponta Delgada',
    });
    expect(byId.get('NODE/9009')).toMatchObject({
      kind: 'SHELTER',
      // A postcode alone is not an address; an invalid phone is dropped.
      addressText: null,
      phone: null,
    });
  });

  it('refuses something that is not an Overpass response', () => {
    expect(() => parseOverpass({ nope: true })).toThrow(/Overpass/);
    expect(() => parseOverpass(null)).toThrow(/Overpass/);
  });

  it('refuses a partial answer (runtime error in "remark"), also from a saved --file', () => {
    expect(() =>
      parseOverpass({
        elements: [],
        remark: 'runtime error: Query timed out in "query" at line 3.',
      }),
    ).toThrow(/partial/);
  });

  it('is pure: the same input gives the same output', () => {
    expect(parseOverpass(fixture, { excluded })).toEqual({ rows, skipped });
  });
});

describe('placeKindOf (R9)', () => {
  it('veterinary is always VET', () => {
    expect(
      placeKindOf({ amenity: 'veterinary', name: 'Canil Municipal' }),
    ).toBe('VET');
  });

  it('shelters are KENNEL when public or named like an official kennel', () => {
    const shelter = (tags: Record<string, string>) =>
      placeKindOf({ amenity: 'animal_shelter', name: 'Abrigo', ...tags });
    expect(shelter({ 'operator:type': 'public' })).toBe('KENNEL');
    expect(shelter({ 'operator:type': 'government' })).toBe('KENNEL');
    expect(shelter({ 'operator:type': 'private' })).toBe('SHELTER');
    expect(shelter({ name: 'Gatil Intermunicipal do Exemplo' })).toBe('KENNEL');
    expect(shelter({ name: 'Centro de Recolha Oficial de Exemplo' })).toBe(
      'KENNEL',
    );
    expect(shelter({ operator: 'CRO de Exemplo' })).toBe('KENNEL');
    expect(shelter({ name: 'CROA de Exemplo' })).toBe('KENNEL');
    expect(shelter({ name: 'Centro de Recolha Animal de Exemplo' })).toBe(
      'KENNEL',
    );
    expect(shelter({ name: 'Canil da Associação Exemplo' })).toBe('SHELTER');
    expect(shelter({ name: 'Microbiologia' })).toBe('SHELTER');
  });

  it('shelters only for wildlife, birds or horses are not places for a found pet', () => {
    const shelter = (subtype: string) =>
      placeKindOf({ amenity: 'animal_shelter', animal_shelter: subtype });
    expect(shelter('wildlife')).toBeNull();
    expect(shelter('bird;wildlife')).toBeNull();
    expect(shelter('horse')).toBeNull();
    expect(shelter('dog')).toBe('SHELTER');
    expect(shelter('cat; horse')).toBe('SHELTER');
    expect(shelter('other')).toBe('SHELTER');
    expect(isPetShelter({ amenity: 'animal_shelter' })).toBe(true);
    expect(isPetShelter({ animal_shelter: 'wildlife' })).toBe(false);
  });

  it('anything else is not a place', () => {
    expect(placeKindOf({ amenity: 'pharmacy' })).toBeNull();
    expect(placeKindOf({})).toBeNull();
  });
});

describe('formatAddress', () => {
  it('prefers addr:full, then street, number, postcode and locality without empty parts', () => {
    expect(formatAddress({ 'addr:full': ' Rua A 1, Porto ' })).toBe(
      'Rua A 1, Porto',
    );
    expect(
      formatAddress({
        'addr:street': 'Rua B',
        'addr:postcode': '4000-000',
        'addr:city': 'Porto',
      }),
    ).toBe('Rua B, 4000-000 Porto');
    expect(formatAddress({ 'addr:city': 'Porto', 'addr:place': 'Foz' })).toBe(
      'Porto',
    );
    expect(formatAddress({ 'addr:housenumber': '3' })).toBeNull();
    expect(formatAddress({ 'addr:full': 'x'.repeat(300) })?.length).toBe(200);
  });
});

describe('parsePhone', () => {
  it('takes the first valid number, adds +351 to 9-digit national numbers', () => {
    expect(parsePhone('+351 22 000 0001;+351 910000002')).toBe('+351220000001');
    expect(parsePhone('910 000 002')).toBe('+351910000002');
    expect(parsePhone('00351 220 000 001')).toBe('+351220000001');
    expect(parsePhone('+351-22-000-0001')).toBe('+351220000001');
    expect(parsePhone('123; 220000001')).toBe('+351220000001');
    expect(parsePhone('800 000 000')).toBe('800000000');
    expect(parsePhone('12345')).toBeNull();
    expect(parsePhone(undefined)).toBeNull();
  });
});
