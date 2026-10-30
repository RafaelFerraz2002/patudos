import {
  type Color,
  type Custody,
  type OrganizationKind,
  type OrganizationVerificationStatus,
  type Sex,
  type Size,
  type Species,
} from '@patudos/shared';
import {
  AMARANTE,
  BOLINHAS_LAST_SEEN,
  LISBOA,
  offsetMeters,
  PORTO,
} from './seed-lost-found.js';

/**
 * Organization accounts (spec §10). Names, addresses, sites, emails, phones and NIFs are
 * obviously made up — never real organizations. Slugs are fixed for the Playwright tests.
 */
export interface SeedOrganization {
  email: string;
  /** Personal name of the account (only the account owner and admins see it). */
  displayName: string;
  kind: OrganizationKind;
  name: string;
  publicSlug: string;
  description: string;
  addressText: string;
  location: { lat: number; lng: number };
  phone: string;
  website: string;
  contactEmail: string;
  openingHours: string;
  /** Valid check digit, made up. */
  nif: string;
  status: OrganizationVerificationStatus;
}

/** Who verifies the seeded organizations. */
export const SEED_ORG_VERIFIER = 'ana.silva@patudos.dev';

export const SEED_ORGANIZATIONS: SeedOrganization[] = [
  {
    email: 'patas.exemplo@patudos.dev',
    displayName: 'Responsável Patas de Exemplo',
    kind: 'ASSOCIATION',
    name: 'Associação Patas de Exemplo',
    publicSlug: 'associacao-patas-de-exemplo',
    description:
      'Associação fictícia de proteção animal criada para dados de demonstração. Recolhemos cães e gatos perdidos no Porto e ajudamos a devolvê-los às famílias.',
    addressText: 'Rua do Exemplo, 100, 4000-000 Porto',
    location: offsetMeters(PORTO, -600, 900),
    phone: '+351 200 000 001',
    website: 'https://example.org/patas-de-exemplo',
    contactEmail: 'geral@example.org',
    openingHours: 'Segunda a sexta: 10h–18h\nSábado: 10h–13h',
    nif: '509999999',
    status: 'VERIFIED',
  },
  {
    email: 'clinica.exemplo@patudos.dev',
    displayName: 'Responsável Clínica Exemplo',
    kind: 'VET',
    name: 'Clínica Veterinária Exemplo de Lisboa',
    publicSlug: 'clinica-veterinaria-exemplo-lisboa',
    description:
      'Clínica veterinária fictícia para dados de demonstração. Lemos microchips gratuitamente a animais encontrados.',
    addressText: 'Avenida Fictícia, 25, 1000-000 Lisboa',
    location: offsetMeters(LISBOA, 500, 300),
    phone: '+351 200 000 002',
    website: 'https://example.org/clinica-exemplo',
    contactEmail: 'clinica@example.org',
    openingHours: 'Todos os dias: 9h–21h\nUrgências 24 h',
    nif: '519999991',
    status: 'VERIFIED',
  },
  {
    email: 'canil.exemplo@patudos.dev',
    displayName: 'Responsável Canil de Exemplo',
    kind: 'MUNICIPAL_KENNEL',
    name: 'Canil Municipal de Exemplo',
    publicSlug: 'canil-municipal-de-exemplo',
    description: 'Canil municipal fictício (pedido ainda em análise).',
    addressText: 'Largo Inventado, 1, 4600-000 Amarante',
    location: offsetMeters(AMARANTE, 400, -300),
    phone: '+351 200 000 003',
    website: 'https://example.org/canil-de-exemplo',
    contactEmail: 'canil@example.org',
    openingHours: 'Segunda a sexta: 9h–17h',
    nif: '508999995',
    status: 'PENDING',
  },
];

export interface SeedOrgFound {
  orgEmail: string;
  species: Species;
  size: Size;
  colors: Color[];
  sex: Sex;
  custody: Custody;
  hoursAgo: number;
  location: { lat: number; lng: number };
  note: string;
}

/** Animals the association took in ("Está em …"), in Porto near the Bolinhas alert. */
export const SEED_ORG_FOUND: SeedOrgFound[] = [
  {
    // Like Bolinhas, ~1.5 km from where it was last seen: generates a match.
    orgEmail: 'patas.exemplo@patudos.dev',
    species: 'DOG',
    size: 'MEDIUM',
    colors: ['BLACK', 'WHITE'],
    sex: 'MALE',
    custody: 'WITH_ME',
    hoursAgo: 3,
    location: offsetMeters(BOLINHAS_LAST_SEEN, -1000, 1100),
    note: 'Recolhido junto ao jardim, está connosco na associação. Muito meigo.',
  },
  {
    orgEmail: 'patas.exemplo@patudos.dev',
    species: 'CAT',
    size: 'SMALL',
    colors: ['ORANGE', 'WHITE'],
    sex: 'FEMALE',
    custody: 'WITH_ME',
    hoursAgo: 20,
    location: offsetMeters(PORTO, -400, 1200),
    note: 'Gata jovem recolhida num quintal, sem chip. Está connosco na associação.',
  },
];
