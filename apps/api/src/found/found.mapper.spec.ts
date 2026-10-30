import { foundReportSchema } from '@patudos/shared';
import { type StorageService } from '../storage/storage.service.js';
import { type UsersService } from '../users/users.service.js';
import { type FoundRow, heldAt, toFoundDto } from './found.mapper.js';

const ORG = {
  publicSlug: 'abrigo-x',
  kind: 'SHELTER' as const,
  name: 'Abrigo X',
};
const storage = { publicUrl: (k: string) => `http://cdn.test/${k}` };
const created = new Date('2026-10-20T10:00:00.000Z');

function users(org: typeof ORG | null) {
  return {
    toPublicDto: (u: { id: string; createdAt: Date }) => ({
      id: u.id,
      displayName: org ? org.name : 'Pessoa',
      avatar: null,
      createdAt: u.createdAt.toISOString(),
      org,
    }),
  } as unknown as UsersService;
}

function row(custody: 'WITH_ME' | 'SEEN_ON_STREET'): FoundRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    reporterId: '22222222-2222-4222-8222-222222222222',
    status: 'OPEN',
    species: 'DOG',
    size: 'MEDIUM',
    colors: ['BLACK'],
    sex: 'MALE',
    custody,
    note: null,
    foundAt: created,
    resolvedAt: null,
    createdAt: created,
    photos: [],
    reporter: {
      id: '22222222-2222-4222-8222-222222222222',
      createdAt: created,
      organization: { createdAt: new Date('2026-10-01T00:00:00.000Z') },
    },
    _count: { matches: 0 },
  } as unknown as FoundRow;
}

const ctx = (org: typeof ORG | null) => ({
  users: users(org),
  storage: storage as unknown as StorageService,
  viewerId: null,
  points: {
    exact: { lat: 41.15, lng: -8.61 },
    public: { lat: 41.151, lng: -8.611 },
  },
  exact: false,
});

describe('heldAt (found.mapper)', () => {
  it('is the organization only with WITH_ME custody, filed since the request', () => {
    const before = new Date('2026-10-01T00:00:00.000Z');
    expect(heldAt('WITH_ME', ORG, created, before)).toEqual(ORG);
    expect(heldAt('WITH_ME', ORG, created, created)).toEqual(ORG);
    expect(heldAt('SEEN_ON_STREET', ORG, created, before)).toBeNull();
    expect(heldAt('WITH_ME', null, created, before)).toBeNull();
    // Filed as a private person, before the organization was requested.
    expect(heldAt('WITH_ME', ORG, before, created)).toBeNull();
    expect(heldAt('WITH_ME', ORG, created, null)).toBeNull();
  });

  it('toFoundDto fills heldAt from the reporter badge and keeps the public point', () => {
    const dto = toFoundDto(row('WITH_ME'), ctx(ORG));
    expect(foundReportSchema.parse(dto)).toEqual(dto);
    expect(dto.heldAt).toEqual(ORG);
    expect(dto.location).toEqual({ lat: 41.151, lng: -8.611 });
    expect(dto.approximate).toBe(true);
    expect(toFoundDto(row('SEEN_ON_STREET'), ctx(ORG)).heldAt).toBeNull();
    expect(toFoundDto(row('WITH_ME'), ctx(null)).heldAt).toBeNull();
  });
});
