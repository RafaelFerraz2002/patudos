import { type OsmPlaceRow } from '../../src/places/place-writes.js';
import { AMARANTE, LISBOA, offsetMeters, PORTO } from './seed-lost-found.js';

/**
 * Fictional places for the found-animal guidance (spec §10). Names, addresses, phones and
 * sites are obviously made up — never OpenStreetMap data. Negative `osmId`s (as OSM editors
 * use for unsaved objects) never collide with a real import, and the import never deletes
 * them. All more than 100 m from the seeded organizations, so none is hidden as a duplicate.
 */
export const SEED_PLACES: OsmPlaceRow[] = [
  {
    osmType: 'NODE',
    osmId: -1n,
    kind: 'VET',
    name: 'Clínica Veterinária Exemplo da Boavista',
    addressText: 'Avenida do Exemplo, 300, 4100-000 Porto',
    location: offsetMeters(PORTO, 300, -2500),
    phone: '+351200000101',
    website: 'https://example.org/vet-boavista',
    openingHours: 'Mo-Fr 09:00-19:00; Sa 09:00-13:00',
  },
  {
    osmType: 'NODE',
    osmId: -2n,
    kind: 'VET',
    name: 'Hospital Veterinário Fictício do Bonfim',
    addressText: 'Rua Inventada, 12, 4300-000 Porto',
    location: offsetMeters(PORTO, 200, 1500),
    phone: '+351200000102',
    website: 'https://example.org/hospital-bonfim',
    openingHours: 'Mo-Su 00:00-24:00',
  },
  {
    osmType: 'NODE',
    osmId: -3n,
    kind: 'SHELTER',
    name: 'Abrigo Imaginário de Gaia',
    addressText: 'Travessa do Exemplo, 5, 4400-000 Vila Nova de Gaia',
    location: offsetMeters(PORTO, -2500, 300),
    phone: '+351200000103',
    website: null,
    openingHours: 'Sa-Su 10:00-17:00',
  },
  {
    osmType: 'NODE',
    osmId: -4n,
    kind: 'VET',
    name: 'Clínica Veterinária Exemplo de Alvalade',
    addressText: 'Rua Fictícia, 40, 1700-000 Lisboa',
    location: offsetMeters(LISBOA, 4000, 800),
    phone: '+351200000104',
    website: 'https://example.org/vet-alvalade',
    openingHours: 'Mo-Fr 09:00-19:00',
  },
  {
    osmType: 'NODE',
    osmId: -5n,
    kind: 'KENNEL',
    name: 'Centro de Recolha Oficial de Exemplo',
    addressText: 'Estrada do Exemplo, 2670-000 Loures',
    location: offsetMeters(LISBOA, 9000, -1000),
    phone: null,
    website: 'https://example.org/cro-exemplo',
    openingHours: 'Mo-Fr 09:00-16:00',
  },
  {
    osmType: 'NODE',
    osmId: -6n,
    kind: 'VET',
    name: 'Consultório Veterinário Exemplo de Amarante',
    addressText: 'Rua do Exemplo, 8, 4600-000 Amarante',
    location: offsetMeters(AMARANTE, -300, 200),
    phone: '+351200000106',
    website: null,
    openingHours: 'Mo-Fr 09:00-19:00',
  },
  {
    osmType: 'NODE',
    osmId: -7n,
    kind: 'SHELTER',
    name: 'Gatil Associativo Imaginário de Amarante',
    addressText: null,
    location: offsetMeters(AMARANTE, 900, 700),
    phone: null,
    website: null,
    openingHours: null,
  },
];
