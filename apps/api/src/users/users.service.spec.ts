import { privateUserSchema, publicUserSchema } from '@patudos/shared';
import { type PhotoCleanupService } from '../media/photo-cleanup.service.js';
import { type PrismaService } from '../prisma/prisma.service.js';
import { type StorageService } from '../storage/storage.service.js';
import { type ErasureGeoRepository } from './erasure.geo.repository.js';
import { type ExportGeoRepository } from './export.geo.repository.js';
import { UsersService } from './users.service.js';

const storage = {
  publicUrl: (key: string) => `http://cdn.test/public/${key}`,
} as unknown as StorageService;
const users = new UsersService(
  {} as PrismaService,
  storage,
  {} as ExportGeoRepository,
  {} as ErasureGeoRepository,
  {} as PhotoCleanupService,
);

const created = new Date('2026-10-01T10:00:00.000Z');
function photo(id: string) {
  const v = (name: string, w: number) => ({
    key: `photos/${id}/${name}.webp`,
    width: w,
    height: w,
  });
  return {
    id,
    status: 'READY' as const,
    variants: {
      thumb: v('thumb', 320),
      medium: v('medium', 1080),
      large: v('large', 2048),
    },
  };
}
const AVATAR = '33333333-3333-4333-8333-333333333333';
const LOGO = '44444444-4444-4444-8444-444444444444';

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    displayName: 'Maria Pessoa',
    createdAt: created,
    status: 'ACTIVE' as const,
    avatarPhoto: photo(AVATAR),
    organization: {
      publicSlug: 'abrigo-x-abc123',
      kind: 'SHELTER' as const,
      name: 'Abrigo X',
      verificationStatus: 'VERIFIED' as const,
      createdAt: created,
      logoPhoto: photo(LOGO),
    },
    ...overrides,
  };
}

describe('UsersService.toPublicDto (decision 69)', () => {
  it('a public organization shows its name, logo and badge ref', () => {
    const dto = users.toPublicDto(row());
    expect(publicUserSchema.parse(dto)).toEqual(dto);
    expect(dto.displayName).toBe('Abrigo X');
    expect(dto.avatar?.id).toBe(LOGO);
    expect(dto.org).toEqual({
      publicSlug: 'abrigo-x-abc123',
      kind: 'SHELTER',
      name: 'Abrigo X',
    });
  });

  it('without a logo, the account avatar stays', () => {
    const r = row();
    const dto = users.toPublicDto({
      ...r,
      organization: { ...r.organization, logoPhoto: null },
    });
    expect(dto.avatar?.id).toBe(AVATAR);
    expect(dto.displayName).toBe('Abrigo X');
  });

  it('an organization under review, rejected or suspended looks personal', () => {
    const r = row();
    for (const dto of [
      users.toPublicDto({
        ...r,
        organization: { ...r.organization, verificationStatus: 'PENDING' },
      }),
      users.toPublicDto({
        ...r,
        organization: { ...r.organization, verificationStatus: 'REJECTED' },
      }),
      users.toPublicDto({ ...r, status: 'SUSPENDED' }),
      users.toPublicDto({ ...r, organization: null }),
    ]) {
      expect(dto.org).toBeNull();
      expect(dto.displayName).toBe('Maria Pessoa');
      expect(dto.avatar?.id).toBe(AVATAR);
    }
  });
});

describe('UsersService.toPrivateDto', () => {
  it('keeps the personal name and avatar, with the account type and badge ref', () => {
    const dto = users.toPrivateDto({
      ...row(),
      email: 'maria@example.org',
      phone: null,
      locale: 'pt-PT',
      role: 'USER',
      accountType: 'ORGANIZATION',
      healthReminders: false,
      passwordHash: 'hash',
      identities: [],
    } as never);
    expect(privateUserSchema.parse(dto)).toEqual(dto);
    expect(dto.displayName).toBe('Maria Pessoa');
    expect(dto.avatar?.id).toBe(AVATAR);
    expect(dto.accountType).toBe('ORGANIZATION');
    expect(dto.healthReminders).toBe(false);
    expect(dto.org?.name).toBe('Abrigo X');
  });

  it('derives authMethods from the password hash and the linked identities (decision 244)', () => {
    const base = {
      ...row(),
      email: 'maria@example.org',
      phone: null,
      locale: 'pt-PT',
      role: 'USER',
      accountType: 'PERSONAL',
      healthReminders: true,
    };
    const methods = (passwordHash: string | null, providers: string[]) =>
      users.toPrivateDto({
        ...base,
        passwordHash,
        identities: providers.map((provider) => ({ provider })),
      } as never).authMethods;
    expect(methods('hash', [])).toEqual(['PASSWORD']);
    expect(methods(null, ['GOOGLE'])).toEqual(['GOOGLE']);
    expect(methods('hash', ['GOOGLE'])).toEqual(['PASSWORD', 'GOOGLE']);
    // APPLE is in the enum but has no sign-in flow: never reported.
    expect(methods('hash', ['APPLE'])).toEqual(['PASSWORD']);
  });
});
