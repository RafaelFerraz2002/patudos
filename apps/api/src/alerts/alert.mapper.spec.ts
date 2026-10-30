import { alertSchema, sightingSchema } from '@patudos/shared';
import { type StorageService } from '../storage/storage.service.js';
import { type UsersService } from '../users/users.service.js';
import {
  type AlertRow,
  alertShareUrl,
  buildAlertSnapshot,
  toAlertDto,
} from './alert.mapper.js';
import { type SightingRow, toSightingDto } from './sighting.mapper.js';

const storage = {
  publicUrl: (key: string) => `http://cdn.test/public/${key}`,
} as unknown as StorageService;
const users = {
  toPublicDto: (u: { id: string; displayName: string; createdAt: Date }) => ({
    id: u.id,
    displayName: u.displayName,
    avatar: null,
    createdAt: u.createdAt.toISOString(),
    org: null,
  }),
} as unknown as UsersService;

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const created = new Date('2026-09-20T10:00:00.000Z');

function photo(id: string) {
  const v = (name: string, w: number) => ({
    key: `photos/${id}/${name}.webp`,
    width: w,
    height: w,
  });
  return {
    id,
    status: 'READY',
    variants: {
      thumb: v('thumb', 320),
      medium: v('medium', 1080),
      large: v('large', 2048),
    },
  };
}

function alertRow(): AlertRow {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    animalId: '44444444-4444-4444-8444-444444444444',
    ownerId: OWNER_ID,
    publicSlug: 'bolinhas-abc123',
    status: 'ACTIVE',
    lastSeenAt: new Date('2026-09-20T08:30:00.000Z'),
    description: 'Fugiu',
    rewardCents: 2500,
    notifiedCount: 4,
    snapshot: {},
    clientRequestId: null,
    resolvedAt: null,
    createdAt: created,
    updatedAt: created,
    animal: {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Bolinhas',
      species: 'DOG',
      breed: { id: 7, species: 'DOG', namePt: 'Rafeiro', nameEn: 'Mixed' },
      sex: 'MALE',
      size: 'SMALL',
      colors: ['BLACK'],
      distinctiveMarks: null,
      publicSlug: 'bolinhas-xyz789',
      microchip: '620098100123456',
    },
    photos: [
      { position: 0, photo: photo('55555555-5555-4555-8555-555555555555') },
      { position: 1, photo: photo('66666666-6666-4666-8666-666666666666') },
    ],
    owner: { id: OWNER_ID, displayName: 'Ana', createdAt: created },
    // 3 SEEN sightings (counted) + 2 HAVE_IT ones (owner-only).
    sightings: [
      { id: '77777777-7777-4777-8777-777777777777' },
      { id: '88888888-8888-4888-8888-888888888888' },
    ],
    _count: { sightings: 3, matches: 2 },
  } as unknown as AlertRow;
}

describe('buildAlertSnapshot', () => {
  it('freezes exactly species, size, colors, sex and name', () => {
    const snapshot = buildAlertSnapshot({
      name: 'Bolinhas',
      species: 'CAT',
      size: 'LARGE',
      colors: ['GREY', 'WHITE'],
      sex: 'FEMALE',
      microchip: '620098100123456',
      ownerId: OWNER_ID,
    } as Parameters<typeof buildAlertSnapshot>[0]);
    expect(snapshot).toEqual({
      species: 'CAT',
      size: 'LARGE',
      colors: ['GREY', 'WHITE'],
      sex: 'FEMALE',
      name: 'Bolinhas',
    });
  });

  it('copies the colours array (later mutations of the animal do not leak in)', () => {
    const colors = ['BLACK' as const];
    const snapshot = buildAlertSnapshot({
      name: 'X',
      species: 'DOG',
      size: 'SMALL',
      colors,
      sex: 'MALE',
    });
    colors.push('WHITE' as never);
    expect(snapshot.colors).toEqual(['BLACK']);
  });
});

describe('alertShareUrl', () => {
  it('joins the web base url and the slug under /a/', () => {
    expect(alertShareUrl('https://patudos.pt/', 'bolinhas-abc123')).toBe(
      'https://patudos.pt/a/bolinhas-abc123',
    );
    expect(alertShareUrl('http://localhost:3001', 's')).toBe(
      'http://localhost:3001/a/s',
    );
  });
});

describe('toAlertDto', () => {
  const lastSeen = { lat: 41.1579, lng: -8.6291 };
  const base = {
    users,
    storage,
    lastSeen,
    webBaseUrl: 'http://localhost:3001',
  };

  it('maps the owner view (isMine, matchesCount) and parses with the shared schema', () => {
    const dto = toAlertDto(alertRow(), { ...base, viewerId: OWNER_ID });
    expect(alertSchema.parse(dto)).toEqual(dto);
    expect(dto).toMatchObject({
      isMine: true,
      matchesCount: 2,
      sightingsCount: 5,
      lastSeenLocation: lastSeen,
      lastSeenAt: '2026-09-20T08:30:00.000Z',
      shareUrl: 'http://localhost:3001/a/bolinhas-abc123',
      rewardCents: 2500,
      notifiedCount: 4,
      resolvedAt: null,
    });
    expect(dto.animal).toEqual({
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Bolinhas',
      species: 'DOG',
      breed: { id: 7, species: 'DOG', namePt: 'Rafeiro', nameEn: 'Mixed' },
      sex: 'MALE',
      size: 'SMALL',
      colors: ['BLACK'],
      distinctiveMarks: null,
      publicSlug: 'bolinhas-xyz789',
    });
    expect(dto.photos.map((p) => p.id)).toEqual([
      '55555555-5555-4555-8555-555555555555',
      '66666666-6666-4666-8666-666666666666',
    ]);
    expect(dto.photos[0]!.large.url).toBe(
      'http://cdn.test/public/photos/55555555-5555-4555-8555-555555555555/large.webp',
    );
    expect(dto).not.toHaveProperty('distanceKm');
  });

  it('never exposes the match count, microchip or snapshot to others', () => {
    for (const viewerId of [OTHER_ID, null]) {
      const dto = toAlertDto(alertRow(), { ...base, viewerId });
      expect(dto).toMatchObject({
        isMine: false,
        matchesCount: 0,
        notifiedCount: null,
        // "Have it" sightings are private to the owner: not counted for others.
        sightingsCount: 3,
      });
      const raw = JSON.stringify(dto);
      expect(raw).not.toContain('620098100123456');
      expect(raw).not.toContain('snapshot');
      expect(raw).not.toContain('clientRequestId');
    }
  });

  it('drops the exact point and the reward of a resolved alert for everyone but the owner', () => {
    const found = {
      ...alertRow(),
      status: 'FOUND' as const,
      resolvedAt: created,
    };
    for (const viewerId of [OTHER_ID, null]) {
      const dto = toAlertDto(found, { ...base, viewerId });
      expect(alertSchema.parse(dto)).toEqual(dto);
      expect(dto).toMatchObject({ lastSeenLocation: null, rewardCents: null });
    }
    const own = toAlertDto(found, { ...base, viewerId: OWNER_ID });
    expect(own).toMatchObject({
      lastSeenLocation: lastSeen,
      rewardCents: 2500,
    });
  });

  it('adds distanceKm only when given', () => {
    const dto = toAlertDto(alertRow(), {
      ...base,
      viewerId: null,
      distanceKm: 1.3,
    });
    expect(dto.distanceKm).toBe(1.3);
  });
});

describe('toSightingDto', () => {
  const row = {
    id: '77777777-7777-4777-8777-777777777777',
    alertId: '33333333-3333-4333-8333-333333333333',
    reporterId: OTHER_ID,
    kind: 'HAVE_IT',
    seenAt: new Date('2026-09-20T09:00:00.000Z'),
    note: null,
    photoId: null,
    contactPhone: '+351912345678',
    ipHash: 'hash',
    locationProvided: true,
    clientRequestId: null,
    createdAt: created,
    photo: null,
    reporter: { id: OTHER_ID, displayName: 'Rui', createdAt: created },
  } as unknown as SightingRow;
  const points = {
    exact: { lat: 41.15, lng: -8.61 },
    public: { lat: 41.151, lng: -8.612 },
  };

  it('gives the alert owner the exact point and the contact phone', () => {
    const dto = toSightingDto(row, { users, storage, isOwner: true, points });
    expect(sightingSchema.parse(dto)).toEqual(dto);
    expect(dto).toMatchObject({
      location: points.exact,
      approximate: false,
      contactPhone: '+351912345678',
    });
  });

  it('gives everyone else the public point and omits contactPhone', () => {
    const dto = toSightingDto(row, { users, storage, isOwner: false, points });
    expect(sightingSchema.parse(dto)).toEqual(dto);
    expect(dto).toMatchObject({ location: points.public, approximate: true });
    expect(dto).not.toHaveProperty('contactPhone');
    expect(JSON.stringify(dto)).not.toContain('hash');
  });

  it('maps an anonymous sighting with reporter null', () => {
    const dto = toSightingDto(
      { ...row, reporterId: null, reporter: null } as SightingRow,
      { users, storage, isOwner: false, points },
    );
    expect(dto.reporter).toBeNull();
  });
});
