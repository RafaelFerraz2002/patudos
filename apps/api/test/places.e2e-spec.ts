import { type INestApplication } from '@nestjs/common';
import {
  type NearbyPlace,
  nearbyPlacePageSchema,
  type OrganizationKind,
  type PlaceKind,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { type LatLng } from '../src/common/geo.js';
import {
  deleteMissingOsmPlaces,
  type OsmPlaceRow,
  upsertOsmPlaces,
} from '../src/places/place-writes.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createReadyPhotoRow,
  createTestOrganization,
  makeAdmin,
  offsetSpot,
  registerUser,
  remoteSpot,
  reviewTestOrganization,
  type TestUser,
} from './helpers.js';

/**
 * GET /places/nearby (found-animal guidance): OSM places merged with public organizations by
 * distance. Every test builds its fixtures around its own remote spot (helpers.remoteSpot), so
 * leftovers from earlier runs (E2E_KEEP_DB) never land inside its radius.
 */
describe('places (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: TestUser;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    admin = await registerUser(app, { displayName: 'Admin Places' });
    await makeAdmin(app, admin.user.id);
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  /** Random positive ids far above anything a test creates twice. */
  let nextOsmId = BigInt(
    9_000_000_000_000 + Math.floor(Math.random() * 1e9) * 1000,
  );

  /** Inserts one OSM place through the import's writer; returns its id. */
  const addPlace = async (
    location: LatLng,
    kind: PlaceKind,
    overrides: Partial<OsmPlaceRow> = {},
  ): Promise<string> => {
    nextOsmId += 1n;
    const row: OsmPlaceRow = {
      osmType: 'NODE',
      osmId: nextOsmId,
      kind,
      name: `Local E2E ${nextOsmId}`,
      addressText: null,
      location,
      phone: null,
      website: null,
      openingHours: null,
      ...overrides,
    };
    await prisma.$transaction((tx) => upsertOsmPlaces(tx, [row], new Date()));
    const place = await prisma.place.findUniqueOrThrow({
      where: { osmType_osmId: { osmType: row.osmType, osmId: row.osmId } },
      select: { id: true },
    });
    return place.id;
  };

  /** A VERIFIED organization of `kind` at `location`. */
  const verifiedOrg = async (
    location: LatLng,
    kind: OrganizationKind,
    overrides: Record<string, unknown> = {},
  ) => {
    const user = await registerUser(app, { displayName: 'Pessoa da Org' });
    const org = await createTestOrganization(app, user.auth, {
      kind,
      location,
      ...overrides,
    });
    await reviewTestOrganization(app, admin.auth, org.id);
    return { user, org };
  };

  const nearby = (
    point: LatLng,
    query: Record<string, string | number> = {},
    auth?: TestUser['auth'],
  ) => {
    const req = http()
      .get('/v1/places/nearby')
      .query({ lat: point.lat, lng: point.lng, ...query });
    return auth ? req.set(auth) : req;
  };

  const items = async (
    point: LatLng,
    query: Record<string, string | number> = {},
    auth?: TestUser['auth'],
  ): Promise<NearbyPlace[]> => {
    const res = await nearby(
      point,
      { radiusKm: 5, limit: 20, ...query },
      auth,
    ).expect(200);
    return nearbyPlacePageSchema.parse(res.body).items;
  };

  const ids = (list: NearbyPlace[]) => list.map((p) => p.id);

  it('anonymous: OSM places and verified organizations together, nearest first', async () => {
    const centre = remoteSpot();
    const vet = await addPlace(offsetSpot(centre, 500), 'VET', {
      name: 'Clínica Exemplo E2E',
      addressText: 'Rua do Teste, 2',
      phone: '+351200000002',
      website: 'https://example.org/vet',
      openingHours: 'Mo-Fr 09:00-19:00',
    });
    const shelter = await addPlace(offsetSpot(centre, 2000), 'SHELTER');
    const orgUser = await registerUser(app, { displayName: 'Pessoa Assoc' });
    const logoPhotoId = await createReadyPhotoRow(app, orgUser.user.id);
    const org = await createTestOrganization(app, orgUser.auth, {
      kind: 'ASSOCIATION',
      location: offsetSpot(centre, 1000),
      logoPhotoId,
    });
    await reviewTestOrganization(app, admin.auth, org.id);

    const res = await nearby(centre, { radiusKm: 5 }).expect(200);
    const page = nearbyPlacePageSchema.parse(res.body);
    expect(ids(page.items)).toEqual([vet, org.id, shelter]);
    expect(page.nextCursor).toBeNull();

    const [osmItem, orgItem] = page.items;
    expect(osmItem).toEqual({
      id: vet,
      source: 'OSM',
      kind: 'VET',
      name: 'Clínica Exemplo E2E',
      addressText: 'Rua do Teste, 2',
      location: expect.objectContaining({}) as unknown,
      phone: '+351200000002',
      website: 'https://example.org/vet',
      openingHours: 'Mo-Fr 09:00-19:00',
      distanceKm: 0.5,
      org: null,
    });
    expect(osmItem!.location.lat).toBeCloseTo(offsetSpot(centre, 500).lat, 6);
    expect(orgItem).toMatchObject({
      id: org.id,
      source: 'ORG',
      kind: 'SHELTER',
      name: org.name,
      addressText: org.addressText,
      phone: org.phone,
      website: org.website,
      openingHours: org.openingHours,
      distanceKm: 1,
      org: {
        id: org.id,
        publicSlug: org.publicSlug,
        kind: 'ASSOCIATION',
        name: org.name,
        verified: true,
      },
    });
    expect(orgItem!.org!.logo?.id).toBe(logoPhotoId);
    // One decimal everywhere.
    for (const item of page.items) {
      expect(Math.round(item.distanceKm * 10) / 10).toBe(item.distanceKm);
    }
  });

  it('a place at the same point as an organization of another family: both, the organization first', async () => {
    const centre = remoteSpot();
    const spot = offsetSpot(centre, 300);
    const { org } = await verifiedOrg(spot, 'ASSOCIATION');
    const vet = await addPlace(spot, 'VET');
    expect(ids(await items(centre))).toEqual([org.id, vet]);
  });

  it('an OSM place within 100 m of a public organization that can stand for it is left out', async () => {
    const centre = remoteSpot();
    const { org: vetOrg } = await verifiedOrg(centre, 'VET');
    const duplicate = await addPlace(offsetSpot(centre, 50), 'VET');
    const neighbour = await addPlace(offsetSpot(centre, 150), 'VET');
    // A shelter next to an association: the association stands for it.
    const assocSpot = offsetSpot(centre, 0, 1500);
    const { org: assoc } = await verifiedOrg(assocSpot, 'ASSOCIATION');
    const shelterDuplicate = await addPlace(
      offsetSpot(assocSpot, 50),
      'SHELTER',
    );
    // The official kennel next to that association ("Amigos do Canil"): both are listed —
    // only a municipal-kennel organization stands for an official kennel.
    const kennelNextToAssoc = await addPlace(
      offsetSpot(assocSpot, -50),
      'KENNEL',
    );
    // A generic OSM shelter next to a verified municipal kennel is that kennel.
    const kennelSpot = offsetSpot(centre, 1500, 1500);
    const { org: kennelOrg } = await verifiedOrg(
      kennelSpot,
      'MUNICIPAL_KENNEL',
    );
    const shelterAtKennel = await addPlace(
      offsetSpot(kennelSpot, 50),
      'SHELTER',
    );
    const kennelAtKennel = await addPlace(
      offsetSpot(kennelSpot, -50),
      'KENNEL',
    );
    // Next to an organization still under review: kept.
    const pendingSpot = offsetSpot(centre, 0, -1500);
    const pendingUser = await registerUser(app);
    await createTestOrganization(app, pendingUser.auth, {
      kind: 'VET',
      location: pendingSpot,
    });
    const nextToPending = await addPlace(offsetSpot(pendingSpot, 50), 'VET');

    const got = ids(await items(centre));
    expect(got).toContain(vetOrg.id);
    expect(got).toContain(assoc.id);
    expect(got).toContain(neighbour);
    expect(got).toContain(nextToPending);
    expect(got).toContain(kennelNextToAssoc);
    expect(got).toContain(kennelOrg.id);
    expect(got).not.toContain(duplicate);
    expect(got).not.toContain(shelterDuplicate);
    expect(got).not.toContain(shelterAtKennel);
    expect(got).not.toContain(kennelAtKennel);
  });

  it('only organizations inside the kind filter and the radius hide an OSM place', async () => {
    const centre = remoteSpot();
    // kind=SHELTER: the municipal kennel is filtered out, so it cannot hide the shelter.
    const { org: kennelOrg } = await verifiedOrg(centre, 'MUNICIPAL_KENNEL');
    const shelter = await addPlace(offsetSpot(centre, 50), 'SHELTER');
    expect(ids(await items(centre))).not.toContain(shelter);
    const shelters = ids(await items(centre, { kind: 'SHELTER' }));
    expect(shelters).toContain(shelter);
    expect(shelters).not.toContain(kennelOrg.id);
    // Radius edge: the organization twin at 5.04 km is outside radiusKm=5, the vet at 4.97 km
    // inside — the vet is listed.
    const far = remoteSpot();
    await verifiedOrg(offsetSpot(far, 5040), 'VET');
    const edgeVet = await addPlace(offsetSpot(far, 4970), 'VET');
    expect(ids(await items(far, { radiusKm: 5 }))).toEqual([edgeVet]);
  });

  it('cursor: limit=2 walks the whole list without repeats or gaps; a malformed cursor is 400', async () => {
    const centre = remoteSpot();
    await addPlace(offsetSpot(centre, 100), 'VET');
    await addPlace(offsetSpot(centre, 700), 'SHELTER');
    await verifiedOrg(offsetSpot(centre, 1200), 'SHELTER');
    // Two at exactly the same point: the tie is broken by (source, id).
    const tie = offsetSpot(centre, 0, 1800);
    await addPlace(tie, 'VET');
    await verifiedOrg(tie, 'MUNICIPAL_KENNEL');
    const all = ids(await items(centre));
    expect(all).toHaveLength(5);

    const walked: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 5; i += 1) {
      const res = await nearby(centre, {
        radiusKm: 5,
        limit: 2,
        ...(cursor ? { cursor } : {}),
      }).expect(200);
      const page = nearbyPlacePageSchema.parse(res.body);
      walked.push(...ids(page.items));
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(walked).toEqual(all);
    expect(cursor).toBeNull();

    const bad = await nearby(centre, { cursor: 'bm9wZQ' }).expect(400);
    expect(bad.body.code).toBe('INVALID_CURSOR');
    // An id that looks like a UUID to a loose check must not reach the ::uuid cast (500).
    for (const id of ['-'.repeat(36), `${'0'.repeat(34)}ab`]) {
      const res = await nearby(centre, {
        cursor: Buffer.from(`0|OSM|${id}`).toString('base64url'),
      }).expect(400);
      expect(res.body.code).toBe('INVALID_CURSOR');
    }
  });

  it('only public organizations: not PENDING, REJECTED or with a suspended user', async () => {
    const centre = remoteSpot();
    const pendingUser = await registerUser(app);
    const pending = await createTestOrganization(app, pendingUser.auth, {
      location: offsetSpot(centre, 200),
    });
    const rejectedUser = await registerUser(app);
    const rejected = await createTestOrganization(app, rejectedUser.auth, {
      location: offsetSpot(centre, 300),
    });
    await reviewTestOrganization(app, admin.auth, rejected.id, {
      action: 'REJECT',
      reason: 'Falta a morada completa.',
    });
    const { user: suspendedUser, org: suspended } = await verifiedOrg(
      offsetSpot(centre, 400),
      'VET',
    );
    await prisma.user.update({
      where: { id: suspendedUser.user.id },
      data: { status: 'SUSPENDED' },
    });
    const { org: visible } = await verifiedOrg(offsetSpot(centre, 500), 'VET');

    const got = ids(await items(centre));
    expect(got).toEqual([visible.id]);
    expect(got).not.toContain(pending.id);
    expect(got).not.toContain(rejected.id);
    expect(got).not.toContain(suspended.id);
  });

  it('blocks either way hide the organization for that viewer (and bring back its OSM twin); anonymous still sees it', async () => {
    const centre = remoteSpot();
    const { user: orgUser, org } = await verifiedOrg(centre, 'VET');
    const twin = await addPlace(offsetSpot(centre, 40), 'VET');
    const blocker = await registerUser(app);
    const blocked = await registerUser(app);
    await http()
      .post(`/v1/users/${orgUser.user.id}/block`)
      .set(blocker.auth)
      .expect((r) => expect([200, 201, 204]).toContain(r.status));
    await http()
      .post(`/v1/users/${blocked.user.id}/block`)
      .set(orgUser.auth)
      .expect((r) => expect([200, 201, 204]).toContain(r.status));

    for (const viewer of [blocker, blocked]) {
      expect(ids(await items(centre, {}, viewer.auth))).toEqual([twin]);
    }
    expect(ids(await items(centre))).toEqual([org.id]);
    const stranger = await registerUser(app);
    expect(ids(await items(centre, {}, stranger.auth))).toEqual([org.id]);
  });

  it('kind filters on the mapped kind: SHELTER includes associations, KENNEL municipal kennels', async () => {
    const centre = remoteSpot();
    const osmShelter = await addPlace(offsetSpot(centre, 100), 'SHELTER');
    const osmKennel = await addPlace(offsetSpot(centre, 300), 'KENNEL');
    const osmVet = await addPlace(offsetSpot(centre, 500), 'VET');
    const { org: assoc } = await verifiedOrg(
      offsetSpot(centre, 700),
      'ASSOCIATION',
    );
    const { org: kennel } = await verifiedOrg(
      offsetSpot(centre, 900),
      'MUNICIPAL_KENNEL',
    );

    expect(ids(await items(centre, { kind: 'SHELTER' }))).toEqual([
      osmShelter,
      assoc.id,
    ]);
    const kennels = await items(centre, { kind: 'KENNEL' });
    expect(ids(kennels)).toEqual([osmKennel, kennel.id]);
    expect(kennels[1]!.org!.kind).toBe('MUNICIPAL_KENNEL');
    expect(ids(await items(centre, { kind: 'VET' }))).toEqual([osmVet]);
  });

  it('radius: 25 km by default, up to 50 km on request', async () => {
    const centre = remoteSpot();
    const far = await addPlace(offsetSpot(centre, 30_000), 'VET');
    const near = await addPlace(offsetSpot(centre, 1000), 'VET');
    const byDefault = await nearby(centre, { limit: 20 }).expect(200);
    expect(ids(nearbyPlacePageSchema.parse(byDefault.body).items)).toEqual([
      near,
    ]);
    const wide = await nearby(centre, { radiusKm: 50, limit: 20 }).expect(200);
    const widePage = nearbyPlacePageSchema.parse(wide.body).items;
    expect(ids(widePage)).toEqual([near, far]);
    expect(widePage[1]!.distanceKm).toBeCloseTo(30, 0);
  });

  it('the default page has 5 items and a cursor to the rest', async () => {
    const centre = remoteSpot();
    for (let i = 1; i <= 6; i += 1)
      await addPlace(offsetSpot(centre, i * 100), 'VET');
    const res = await nearby(centre, { radiusKm: 5 }).expect(200);
    const page = nearbyPlacePageSchema.parse(res.body);
    expect(page.items).toHaveLength(5);
    expect(page.nextCursor).not.toBeNull();
  });

  it('422 for bad coordinates, radius, limit or kind', async () => {
    const p = { lat: 41.1, lng: -8.6 };
    for (const query of [
      { lat: 91, lng: p.lng },
      { lat: p.lat },
      { lng: p.lng },
      { ...p, radiusKm: 51 },
      { ...p, radiusKm: 1.5 },
      { ...p, radiusKm: 0 },
      { ...p, limit: 21 },
      { ...p, kind: 'ZOO' },
      { lat: 'abc', lng: p.lng },
      // Empty values must not coerce to (0, 0).
      { lat: '', lng: '' },
      { lat: ' ', lng: p.lng },
    ]) {
      const res = await http().get('/v1/places/nearby').query(query);
      expect(res.status, JSON.stringify(query)).toBe(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });

  it('import writer: upsert by (osmType, osmId) updates in place; deleteMissing removes unseen positive ids only', async () => {
    const spot = remoteSpot();
    const keepId = nextOsmId + 10n;
    const goneId = nextOsmId + 11n;
    nextOsmId += 20n;
    const row = (osmId: bigint, name: string): OsmPlaceRow => ({
      osmType: 'WAY',
      osmId,
      kind: 'VET',
      name,
      addressText: null,
      location: spot,
      phone: null,
      website: null,
      openingHours: null,
    });
    const seedRow: OsmPlaceRow = {
      ...row(-999_001n, 'Seed E2E'),
      osmType: 'NODE',
    };
    const first = new Date('2026-01-01T00:00:00Z');
    await prisma.$transaction((tx) =>
      upsertOsmPlaces(
        tx,
        [row(keepId, 'Antes'), row(goneId, 'Vai sair'), seedRow],
        first,
      ),
    );
    const before = await prisma.place.findUniqueOrThrow({
      where: { osmType_osmId: { osmType: 'WAY', osmId: keepId } },
    });

    const second = new Date('2026-02-01T00:00:00Z');
    const removed = await prisma.$transaction(async (tx) => {
      await upsertOsmPlaces(
        tx,
        [
          {
            ...row(keepId, 'Depois'),
            location: offsetSpot(spot, 500),
            kind: 'SHELTER',
          },
        ],
        second,
      );
      // Everything else this suite created stays: keep all positive rows except `goneId`.
      const others = await tx.place.findMany({
        where: { osmId: { gt: 0n }, NOT: { osmType: 'WAY', osmId: goneId } },
        select: { osmType: true, osmId: true },
      });
      return deleteMissingOsmPlaces(tx, others);
    });
    expect(removed).toBe(1);

    const after = await prisma.place.findUniqueOrThrow({
      where: { osmType_osmId: { osmType: 'WAY', osmId: keepId } },
    });
    expect(after.id).toBe(before.id);
    expect(after.name).toBe('Depois');
    expect(after.kind).toBe('SHELTER');
    expect(after.importedAt.toISOString()).toBe(second.toISOString());
    expect(
      await prisma.place.count({ where: { osmType: 'WAY', osmId: goneId } }),
    ).toBe(0);
    // The seed's negative ids survive any import.
    expect(
      await prisma.place.count({
        where: { osmType: 'NODE', osmId: -999_001n },
      }),
    ).toBe(1);
    const moved = await items(offsetSpot(spot, 500), { radiusKm: 1 });
    expect(ids(moved)).toContain(after.id);
  });
});
