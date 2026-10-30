import {
  type AdminOrganization,
  type FoundReport,
  type OwnOrganization,
  type PublicOrganization,
} from '@patudos/shared';

/** Organizations for the Jest tests of the organization screens (never imported by the app). */
export const SLUG = 'associacao-patas-de-exemplo';
export const ORG_ID = '969b5d13-c883-40bc-8a04-f511f497201b';
export const ORG_USER_ID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';

export const publicOrg: PublicOrganization = {
  id: ORG_ID,
  publicSlug: SLUG,
  kind: 'ASSOCIATION',
  name: 'Associação Patas de Exemplo',
  description: 'Recolhemos cães e gatos perdidos no Porto.',
  addressText: 'Rua do Exemplo, 100, 4000-000 Porto',
  location: { lat: 41.1525, lng: -8.6183 },
  phone: '+351200000001',
  website: 'https://example.org/patas-de-exemplo',
  contactEmail: 'geral@example.org',
  openingHours: 'Segunda a sexta: 10h–18h\nSábado: 10h–13h',
  logo: null,
  verifiedAt: '2026-10-01T10:00:00.000Z',
};

export function ownOrg(overrides: Partial<OwnOrganization> = {}): OwnOrganization {
  return {
    ...publicOrg,
    verifiedAt: null,
    nif: '123456789',
    verificationStatus: 'PENDING',
    rejectionReason: null,
    submittedAt: '2026-10-29T10:00:00.000Z',
    createdAt: '2026-10-29T10:00:00.000Z',
    shareUrl: `http://localhost:3001/o/${SLUG}`,
    ...overrides,
  };
}

export function adminOrg(overrides: Partial<AdminOrganization> = {}): AdminOrganization {
  return {
    ...ownOrg(),
    requester: {
      id: ORG_USER_ID,
      displayName: 'Paula Exemplo',
      email: 'patas.exemplo@patudos.dev',
      status: 'ACTIVE',
      createdAt: '2026-09-01T10:00:00.000Z',
    },
    updatedAt: '2026-10-29T09:30:00.000Z',
    ...overrides,
  };
}

export const orgRef = { publicSlug: SLUG, kind: 'ASSOCIATION' as const, name: publicOrg.name };

export function foundReport(overrides: Partial<FoundReport> = {}): FoundReport {
  return {
    id: 'a37088fa-e0c7-419e-9cfb-eff5a20416cb',
    status: 'OPEN',
    species: 'DOG',
    size: 'MEDIUM',
    colors: ['BLACK', 'WHITE'],
    sex: 'MALE',
    custody: 'WITH_ME',
    note: null,
    location: { lat: 41.152, lng: -8.612 },
    approximate: true,
    foundAt: '2026-10-28T10:00:00.000Z',
    photos: [],
    reporter: {
      id: ORG_USER_ID,
      displayName: publicOrg.name,
      avatar: null,
      createdAt: '2026-09-01T10:00:00.000Z',
      org: orgRef,
    },
    heldAt: orgRef,
    isMine: false,
    matchesCount: 0,
    resolvedAt: null,
    createdAt: '2026-10-28T10:00:00.000Z',
    ...overrides,
  };
}
