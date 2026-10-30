import { type NearbyPlace } from '@patudos/shared';

/** Places for the Jest tests of the found-animal guidance (never imported by the app). */
export const orgPlace: NearbyPlace = {
  id: '969b5d13-c883-40bc-8a04-f511f497201b',
  source: 'ORG',
  kind: 'SHELTER',
  name: 'Associação Patas de Exemplo',
  addressText: 'Rua do Exemplo, 100, 4000-000 Porto',
  location: { lat: 41.1525, lng: -8.6183 },
  phone: '+351200000001',
  website: 'https://example.org/patas-de-exemplo',
  openingHours: 'Segunda a sexta: 10h–18h\nSábado: 10h–13h',
  distanceKm: 1.1,
  org: {
    id: '969b5d13-c883-40bc-8a04-f511f497201b',
    publicSlug: 'associacao-patas-de-exemplo',
    kind: 'ASSOCIATION',
    name: 'Associação Patas de Exemplo',
    logo: null,
    verified: true,
  },
};

export const osmVet: NearbyPlace = {
  id: '5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  source: 'OSM',
  kind: 'VET',
  name: 'Clínica Veterinária Exemplo da Boavista',
  addressText: 'Avenida do Exemplo, 300, Porto',
  location: { lat: 41.1601, lng: -8.6402 },
  phone: '+351 200 000 101',
  website: null,
  openingHours: 'Mo-Fr 09:00-19:00',
  distanceKm: 2.4,
  org: null,
};

/** An OSM shelter with neither address nor phone (e.g. the seed's Amarante gatil). */
export const osmShelterBare: NearbyPlace = {
  id: '6e2d3c4b-5f6a-4b7c-9d8e-0f1a2b3c4d5e',
  source: 'OSM',
  kind: 'SHELTER',
  name: 'Gatil Associativo Imaginário de Amarante',
  addressText: null,
  location: { lat: 41.27, lng: -8.08 },
  phone: null,
  website: null,
  openingHours: null,
  distanceKm: 48.4,
  org: null,
};
