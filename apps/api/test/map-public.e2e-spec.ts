import { type INestApplication } from '@nestjs/common';
import {
  ALERT_ERROR_CODES,
  COMMON_ERROR_CODES,
  foundReportSchema,
  MAP_MAX_ITEMS,
  type MapItem,
  mapResponseSchema,
  notificationPageSchema,
  publicAlertSchema,
  publicSightingCreatedSchema,
  sightingPageSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { type LatLng } from '../src/common/geo.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  bboxAround,
  createPublicSighting,
  createReadyPhotoRow,
  createTestAlert,
  createTestAnimal,
  createTestFoundReport,
  createTestSighting,
  minutesAgo,
  offsetSpot,
  registerUser,
  remoteSpot,
  type TestUser,
} from './helpers.js';

const DAY_MIN = 24 * 60;

describe('map & public alert endpoints (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await flushBackgroundJobs();
    await app.close();
  });

  /** An owner with a DOG (one photo) and an ACTIVE alert last seen at `spot`. */
  async function lostDog(
    spot: LatLng,
    name = 'Bolinhas',
    alert: Record<string, unknown> = {},
  ) {
    const owner = await registerUser(app, { displayName: 'Dona' });
    const photoId = await createReadyPhotoRow(app, owner.user.id);
    const animal = await createTestAnimal(app, owner.auth, {
      name,
      photoIds: [photoId],
    });
    const created = await createTestAlert(app, owner.auth, animal.id, {
      lastSeenLocation: spot,
      ...alert,
    });
    await flushBackgroundJobs();
    return { owner, animal, alert: created };
  }

  async function getMap(query: Record<string, string>, viewer?: TestUser) {
    const req = http().get('/v1/map').query(query);
    if (viewer) req.set(viewer.auth);
    const res = await req.expect(200);
    return mapResponseSchema.parse(res.body);
  }

  const ids = (items: MapItem[]) => items.map((i) => `${i.type}:${i.id}`);

  // ---------- GET /map ----------

  describe('GET /map', () => {
    let spot: LatLng;
    let dog: Awaited<ReturnType<typeof lostDog>>;
    let sightingId: string;
    let finder: TestUser;
    let foundId: string;

    beforeAll(async () => {
      spot = remoteSpot();
      dog = await lostDog(spot);
      const sighter = await registerUser(app, { displayName: 'Rui' });
      sightingId = (
        await createTestSighting(app, sighter.auth, dog.alert.id, {
          location: offsetSpot(spot, 800),
          seenAt: minutesAgo(30),
        })
      ).id;
      finder = await registerUser(app, { displayName: 'Finder' });
      const photo = await createReadyPhotoRow(app, finder.user.id);
      const { report } = await createTestFoundReport(app, finder.auth, {
        species: 'CAT',
        location: offsetSpot(spot, -1500),
        foundAt: minutesAgo(10),
        photoIds: [photo],
      });
      foundId = report.id;
      await flushBackgroundJobs();
    });

    it('returns ACTIVE alerts, OPEN found reports and sightings inside the bbox, newest first', async () => {
      const map = await getMap({ bbox: bboxAround(spot) });
      expect(map.truncated).toBe(false);
      expect(ids(map.items).sort()).toEqual(
        [
          `ALERT:${dog.alert.id}`,
          `SIGHTING:${sightingId}`,
          `FOUND:${foundId}`,
        ].sort(),
      );
      const ats = map.items.map((i) => i.at);
      expect(ats).toEqual([...ats].sort().reverse());

      const alert = map.items.find((i) => i.type === 'ALERT')!;
      expect(alert).toMatchObject({
        id: dog.alert.id,
        alertId: dog.alert.id,
        species: 'DOG',
        title: 'Bolinhas',
        at: dog.alert.lastSeenAt,
        lat: dog.alert.lastSeenLocation!.lat,
        lng: dog.alert.lastSeenLocation!.lng,
      });
      expect(alert.thumb?.url).toContain('thumb.webp');

      // Sightings and found reports: the public (fuzzed) point, never the exact one.
      const publicSightings = sightingPageSchema.parse(
        (await http().get(`/v1/alerts/${dog.alert.id}/sightings`).expect(200))
          .body,
      );
      const sighting = map.items.find((i) => i.type === 'SIGHTING')!;
      expect(sighting).toMatchObject({
        id: sightingId,
        alertId: dog.alert.id,
        species: 'DOG',
        title: 'Bolinhas',
        thumb: null,
        ...publicSightings.items[0]!.location,
      });

      const publicReport = foundReportSchema.parse(
        (await http().get(`/v1/found-reports/${foundId}`).expect(200)).body,
      );
      const found = map.items.find((i) => i.type === 'FOUND')!;
      expect(found).toMatchObject({
        id: foundId,
        alertId: null,
        species: 'CAT',
        title: 'CAT',
        at: publicReport.foundAt,
        ...publicReport.location,
      });
      expect(found.thumb?.url).toContain('thumb.webp');
    });

    it('filters by species and by types', async () => {
      const cats = await getMap({ bbox: bboxAround(spot), species: 'CAT' });
      expect(ids(cats.items)).toEqual([`FOUND:${foundId}`]);

      const noFound = await getMap({
        bbox: bboxAround(spot),
        types: 'ALERT,SIGHTING',
      });
      expect(ids(noFound.items).sort()).toEqual(
        [`ALERT:${dog.alert.id}`, `SIGHTING:${sightingId}`].sort(),
      );

      const onlySightings = await getMap({
        bbox: bboxAround(spot),
        types: 'SIGHTING',
      });
      expect(ids(onlySightings.items)).toEqual([`SIGHTING:${sightingId}`]);
    });

    it('rejects unknown types, malformed and oversized bboxes with 422', async () => {
      const badType = await http()
        .get('/v1/map')
        .query({ bbox: bboxAround(spot), types: 'ALERT,POST' })
        .expect(422);
      expect(badType.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
      expect(badType.body.details).toEqual([
        expect.objectContaining({ field: 'types' }),
      ]);

      for (const bbox of [
        bboxAround(spot, 1.01),
        '-8.5,41.1,-8.7,41.2',
        'porto',
      ]) {
        const res = await http().get('/v1/map').query({ bbox }).expect(422);
        expect(res.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
        expect(res.body.details).toEqual([
          expect.objectContaining({ field: 'bbox' }),
        ]);
      }
      await http().get('/v1/map').expect(422);
    });

    it('excludes items outside the bbox', async () => {
      const elsewhere = await getMap({
        bbox: bboxAround(offsetSpot(spot, 50_000)),
      });
      expect(ids(elsewhere.items)).not.toContain(`ALERT:${dog.alert.id}`);
      expect(ids(elsewhere.items)).not.toContain(`FOUND:${foundId}`);
    });

    it('applies since to found reports and sightings (default: the last 30 days), never to ACTIVE alerts', async () => {
      // Outside bboxAround(spot): an ACTIVE alert shows whatever since, so it would join
      // the other tests' pins.
      const oldSpot = offsetSpot(spot, 30_000, 30_000);
      const old = await lostDog(oldSpot, 'Farrusco', {
        lastSeenAt: minutesAgo(40 * DAY_MIN),
      });
      const bbox = bboxAround(oldSpot, 0.01);
      // Still missing after 40 days: the alert shows with the default since...
      expect(ids((await getMap({ bbox })).items)).toEqual([
        `ALERT:${old.alert.id}`,
      ]);
      // ...and with any since.
      expect(
        ids((await getMap({ bbox, since: minutesAgo(20) })).items),
      ).toEqual([`ALERT:${old.alert.id}`]);
      const recentOnly = await getMap({
        bbox: bboxAround(spot),
        since: minutesAgo(20),
      });
      // The sighting (seen 30 min ago) is older; the alert (last seen 1 h ago) still shows.
      expect(ids(recentOnly.items).sort()).toEqual(
        [`ALERT:${dog.alert.id}`, `FOUND:${foundId}`].sort(),
      );
    });

    it('hides alerts, sightings and reports of users hidden for the viewer', async () => {
      const viewer = await registerUser(app, { displayName: 'Viewer' });
      await http()
        .post(`/v1/users/${dog.owner.user.id}/block`)
        .set(viewer.auth)
        .expect(204);
      const afterOwnerBlock = await getMap({ bbox: bboxAround(spot) }, viewer);
      expect(ids(afterOwnerBlock.items)).toEqual([`FOUND:${foundId}`]);

      // Blocked the other way round: the finder blocks the viewer.
      await http()
        .post(`/v1/users/${viewer.user.id}/block`)
        .set(finder.auth)
        .expect(204);
      const afterBoth = await getMap({ bbox: bboxAround(spot) }, viewer);
      expect(afterBoth.items).toEqual([]);

      // Anonymous viewers still see everything.
      expect((await getMap({ bbox: bboxAround(spot) })).items).toHaveLength(3);
    });

    it(`caps the result at ${MAP_MAX_ITEMS} items and flags truncated`, async () => {
      const crowded = remoteSpot();
      const { alert } = await lostDog(crowded, 'Popular');
      await prisma.$executeRaw`
        INSERT INTO "Sighting" (id, "alertId", kind, "seenAt", location, "publicLocation")
        SELECT gen_random_uuid(), ${alert.id}::uuid, 'SEEN', now() - (g * interval '1 second'),
               ST_SetSRID(ST_MakePoint(${crowded.lng}::float8, ${crowded.lat}::float8), 4326)::geography,
               ST_SetSRID(ST_MakePoint(${crowded.lng}::float8, ${crowded.lat}::float8), 4326)::geography
        FROM generate_series(1, ${MAP_MAX_ITEMS + 1}) AS g`;
      const map = await getMap({ bbox: bboxAround(crowded, 0.01) });
      expect(map.items).toHaveLength(MAP_MAX_ITEMS);
      expect(map.truncated).toBe(true);
    });
  });

  // ---------- public alert endpoints ----------

  describe('public alert endpoints', () => {
    const publicUrl = (slug: string) => `/v1/public/alerts/${slug}`;

    it('GET /public/alerts/:slug returns the alert with its latest approximate sightings', async () => {
      const spot = remoteSpot();
      const dog = await lostDog(spot);
      const sighter = await registerUser(app);
      const seen = await createTestSighting(app, sighter.auth, dog.alert.id, {
        location: offsetSpot(spot, 500),
      });

      // Even with the owner's token the public view is anonymous.
      const res = await http()
        .get(publicUrl(dog.alert.publicSlug))
        .set(dog.owner.auth)
        .expect(200);
      const page = publicAlertSchema.parse(res.body);
      expect(page).toMatchObject({
        id: dog.alert.id,
        status: 'ACTIVE',
        isMine: false,
        matchesCount: 0,
        sightingsCount: 1,
      });
      expect(page.sightings).toHaveLength(1);
      expect(page.sightings[0]).toMatchObject({
        id: seen.id,
        approximate: true,
      });
      expect(page.sightings[0]!.location).not.toEqual(offsetSpot(spot, 500));
      expect(page.sightings[0]).not.toHaveProperty('contactPhone');
    });

    it('shows FOUND alerts (the happy ending) and 404s cancelled or unknown ones', async () => {
      const found = await lostDog(remoteSpot(), 'Bolinhas', {
        rewardCents: 2000,
      });
      await createPublicSighting(app, found.alert.publicSlug);
      await http()
        .post(`/v1/alerts/${found.alert.id}/found`)
        .set(found.owner.auth)
        .send({})
        .expect(200);
      const page = publicAlertSchema.parse(
        (await http().get(publicUrl(found.alert.publicSlug)).expect(200)).body,
      );
      expect(page.status).toBe('FOUND');
      // Once found, the page no longer points at the owner's last-seen spot (often their
      // home) nor offers the reward; the approximate sightings go with the map.
      expect(page).toMatchObject({
        lastSeenLocation: null,
        rewardCents: null,
        sightings: [],
      });

      const cancelled = await lostDog(remoteSpot());
      await http()
        .post(`/v1/alerts/${cancelled.alert.id}/cancel`)
        .set(cancelled.owner.auth)
        .expect(200);
      const res = await http()
        .get(publicUrl(cancelled.alert.publicSlug))
        .expect(404);
      expect(res.body.code).toBe(ALERT_ERROR_CODES.ALERT_NOT_FOUND);
      await http().get(publicUrl('nao-existe-123')).expect(404);
    });

    it('POST /public/alerts/:slug/sightings creates an anonymous sighting the owner sees with reporter null', async () => {
      const spot = remoteSpot();
      const dog = await lostDog(spot);
      const location = offsetSpot(spot, 600);
      const res = await http()
        .post(`${publicUrl(dog.alert.publicSlug)}/sightings`)
        // photoId is not part of the public body: stripped, not an error.
        .send({
          seenAt: minutesAgo(15),
          location,
          note: 'Junto à escola',
          photoId: '00000000-0000-4000-8000-000000000000',
        })
        .expect(201);
      const { id } = publicSightingCreatedSchema.parse(res.body);
      expect(Object.keys(res.body)).toEqual(['id']);

      const own = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${dog.alert.id}/sightings`)
            .set(dog.owner.auth)
            .expect(200)
        ).body,
      );
      expect(own.items).toHaveLength(1);
      expect(own.items[0]).toMatchObject({
        id,
        kind: 'SEEN',
        reporter: null,
        note: 'Junto à escola',
        approximate: false,
        location,
        photo: null,
      });

      const row = await prisma.sighting.findUniqueOrThrow({ where: { id } });
      expect(row.reporterId).toBeNull();
      expect(row.ipHash).toMatch(/^[0-9a-f]{32}$/);
    });

    it('treats a filled honeypot as a bot: 204, nothing stored', async () => {
      const dog = await lostDog(remoteSpot());
      const url = publicUrl(dog.alert.publicSlug);
      const seen = await http()
        .post(`${url}/sightings`)
        .send({
          seenAt: minutesAgo(15),
          location: { lat: 41.16, lng: -8.63 },
          website: 'http://spam.example',
        })
        .expect(204);
      expect(seen.text).toBe('');
      await http()
        .post(`${url}/have-it`)
        .send({ note: 'Tenho o teu cão', website: 'x' })
        .expect(204);
      await flushBackgroundJobs();
      expect(
        await prisma.sighting.count({ where: { alertId: dog.alert.id } }),
      ).toBe(0);
      expect(
        await prisma.notification.count({
          where: { userId: dog.owner.user.id },
        }),
      ).toBe(0);
    });

    it('have-it without a phone needs a note of 10+ characters (422 CONTACT_REQUIRED)', async () => {
      const dog = await lostDog(remoteSpot());
      const url = publicUrl(dog.alert.publicSlug);
      const res = await http()
        .post(`${url}/have-it`)
        .send({ note: 'Tenho-o' })
        .expect(422);
      expect(res.body.code).toBe(COMMON_ERROR_CODES.CONTACT_REQUIRED);
      await http()
        .post(`${url}/have-it`)
        .send({ note: 'Tenho-o', contactPhone: '912 345 678' })
        .expect(201);
      await http()
        .post(`${url}/have-it`)
        .send({ note: 'Está comigo no café da esquina' })
        .expect(201);
      expect(
        await prisma.sighting.count({ where: { alertId: dog.alert.id } }),
      ).toBe(2);
    });

    it('rejects sightings on FOUND alerts (422) and invalid bodies (422)', async () => {
      const dog = await lostDog(remoteSpot());
      const url = publicUrl(dog.alert.publicSlug);
      const invalid = await http()
        .post(`${url}/sightings`)
        .send({ seenAt: 'ontem', location: { lat: 100, lng: 0 } })
        .expect(422);
      expect(invalid.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
      await http().post(`${url}/have-it`).send({ note: 'ok' }).expect(422);
      await http()
        .post(`${url}/have-it`)
        .send({ note: 'Tenho-o', contactPhone: '12ab' })
        .expect(422);

      await http()
        .post(`/v1/alerts/${dog.alert.id}/found`)
        .set(dog.owner.auth)
        .send({})
        .expect(200);
      const res = await http()
        .post(`${url}/sightings`)
        .send({ seenAt: minutesAgo(5), location: { lat: 41.16, lng: -8.63 } })
        .expect(422);
      expect(res.body.code).toBe(ALERT_ERROR_CODES.ALERT_NOT_ACTIVE);
      await http()
        .post(`${publicUrl('nao-existe-123')}/sightings`)
        .send({ seenAt: minutesAgo(5), location: { lat: 41.16, lng: -8.63 } })
        .expect(404);
    });

    it('bounds the anonymous seenAt like the app (SEEN_AT_IN_FUTURE / SEEN_AT_BEFORE_LOSS); have-it is stamped now', async () => {
      const lastSeenAt = Date.now() - 3 * 86_400_000;
      const dog = await lostDog(remoteSpot(), 'Relógio', {
        lastSeenAt: new Date(lastSeenAt).toISOString(),
      });
      const url = publicUrl(dog.alert.publicSlug);
      const location = { lat: 41.16, lng: -8.63 };
      const future = await http()
        .post(`${url}/sightings`)
        .send({ seenAt: '2099-01-01T00:00:00.000Z', location })
        .expect(422);
      expect(future.body.code).toBe(ALERT_ERROR_CODES.SEEN_AT_IN_FUTURE);
      const before = await http()
        .post(`${url}/sightings`)
        .send({
          seenAt: new Date(lastSeenAt - 8 * 86_400_000).toISOString(),
          location,
        })
        .expect(422);
      expect(before.body.code).toBe(ALERT_ERROR_CODES.SEEN_AT_BEFORE_LOSS);
      expect(
        await prisma.sighting.count({ where: { alertId: dog.alert.id } }),
      ).toBe(0);

      await http()
        .post(`${url}/sightings`)
        .send({ seenAt: minutesAgo(5), location })
        .expect(201);
      // "Encontrei este animal" has no client date: the server's clock is always in range.
      await http()
        .post(`${url}/have-it`)
        .send({ note: 'Está aqui comigo' })
        .expect(201);
      const rows = await prisma.sighting.findMany({
        where: { alertId: dog.alert.id },
        select: { kind: true, seenAt: true },
      });
      expect(rows.map((r) => r.kind).sort()).toEqual(['HAVE_IT', 'SEEN']);
      for (const r of rows) {
        expect(r.seenAt.getTime()).toBeLessThanOrEqual(Date.now());
        expect(r.seenAt.getTime()).toBeGreaterThan(lastSeenAt);
      }
    });

    it('POST /public/alerts/:slug/have-it notifies the owner; the phone is only shown to them', async () => {
      const spot = remoteSpot();
      const dog = await lostDog(spot);
      const res = await http()
        .post(`${publicUrl(dog.alert.publicSlug)}/have-it`)
        .send({
          note: '  Está comigo em casa  ',
          contactPhone: '+351 912 345 678',
        })
        .expect(201);
      const { id } = publicSightingCreatedSchema.parse(res.body);
      await flushBackgroundJobs();

      const notes = notificationPageSchema.parse(
        (
          await http()
            .get('/v1/me/notifications')
            .set(dog.owner.auth)
            .expect(200)
        ).body,
      );
      expect(notes.items.map((n) => n.type)).toEqual(['HAVE_IT']);
      expect(notes.items[0]!.payload).toMatchObject({
        alertId: dog.alert.id,
        sightingId: id,
        animalName: 'Bolinhas',
      });

      const own = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${dog.alert.id}/sightings`)
            .set(dog.owner.auth)
            .expect(200)
        ).body,
      );
      expect(own.items[0]).toMatchObject({
        id,
        kind: 'HAVE_IT',
        reporter: null,
        note: 'Está comigo em casa',
        contactPhone: '+351912345678',
        // No location given: the alert's last-seen point.
        location: dog.alert.lastSeenLocation,
      });
      expect(
        Date.now() - new Date(own.items[0]!.seenAt).getTime(),
      ).toBeLessThan(60_000);
      // The defaulted point is already public: stored as both the exact and public point.
      const [dist] = await prisma.$queryRaw<{ metres: number }[]>`
        SELECT ST_Distance(location, "publicLocation") AS metres
        FROM "Sighting" WHERE id = ${id}::uuid`;
      expect(Number(dist!.metres)).toBe(0);
    });

    it('keeps HAVE_IT sightings private to the alert owner (lists, counts, public page, map)', async () => {
      const spot = remoteSpot();
      const dog = await lostDog(spot);
      const seenId = await createPublicSighting(app, dog.alert.publicSlug, {
        location: offsetSpot(spot, 400),
      });
      const { body } = await http()
        .post(`${publicUrl(dog.alert.publicSlug)}/have-it`)
        .send({
          note: 'Está na Rua das Flores 12, liga 912345678',
          contactPhone: '+351 912 345 678',
          location: offsetSpot(spot, 700),
        })
        .expect(201);
      const haveItId = body.id as string;
      const other = await registerUser(app);
      const sightingsUrl = `/v1/alerts/${dog.alert.id}/sightings`;

      // The owner sees both, with the contact phone, in the list, the trail and the count.
      for (const url of [sightingsUrl, `${sightingsUrl}?order=seenAt`]) {
        const own = sightingPageSchema.parse(
          (await http().get(url).set(dog.owner.auth).expect(200)).body,
        );
        expect(own.items.map((s) => s.id).sort()).toEqual(
          [seenId, haveItId].sort(),
        );
        expect(own.items.find((s) => s.id === haveItId)).toMatchObject({
          kind: 'HAVE_IT',
          contactPhone: '+351912345678',
        });
      }
      const ownAlert = await http()
        .get(`/v1/alerts/${dog.alert.id}`)
        .set(dog.owner.auth)
        .expect(200);
      expect(ownAlert.body.sightingsCount).toBe(2);

      // Everyone else: only the SEEN sighting, and it is the only one counted.
      for (const viewer of [other, undefined]) {
        for (const url of [sightingsUrl, `${sightingsUrl}?order=seenAt`]) {
          const req = http().get(url);
          if (viewer) req.set(viewer.auth);
          const page = sightingPageSchema.parse((await req.expect(200)).body);
          expect(page.items.map((s) => s.id)).toEqual([seenId]);
        }
        const req = http().get(`/v1/alerts/${dog.alert.id}`);
        if (viewer) req.set(viewer.auth);
        expect((await req.expect(200)).body.sightingsCount).toBe(1);
      }
      const publicPage = publicAlertSchema.parse(
        (await http().get(publicUrl(dog.alert.publicSlug)).expect(200)).body,
      );
      expect(publicPage.sightingsCount).toBe(1);
      expect(publicPage.sightings.map((s) => s.id)).toEqual([seenId]);
      for (const viewer of [other, dog.owner, undefined]) {
        const map = await getMap({ bbox: bboxAround(spot) }, viewer);
        expect(ids(map.items).sort()).toEqual(
          [`ALERT:${dog.alert.id}`, `SIGHTING:${seenId}`].sort(),
        );
      }
    });

    it('have-it with a location stores it exact for the owner and a fuzzed public copy', async () => {
      const spot = remoteSpot();
      const dog = await lostDog(spot);
      const location = offsetSpot(spot, 700);
      const { body } = await http()
        .post(`${publicUrl(dog.alert.publicSlug)}/have-it`)
        .send({ note: 'Encontrei-o', location })
        .expect(201);
      const own = await http()
        .get(`/v1/alerts/${dog.alert.id}/sightings`)
        .set(dog.owner.auth)
        .expect(200);
      expect(own.body.items[0]).toMatchObject({
        id: body.id,
        location,
        locationProvided: true,
        contactPhone: null,
      });
      const [dist] = await prisma.$queryRaw<{ metres: number }[]>`
        SELECT ST_Distance(location, "publicLocation") AS metres
        FROM "Sighting" WHERE id = ${body.id}::uuid`;
      expect(Number(dist!.metres)).toBeGreaterThanOrEqual(95);
    });

    it('have-it without a location is flagged locationProvided: false (placeholder point)', async () => {
      const spot = remoteSpot();
      const dog = await lostDog(spot);
      const { body } = await http()
        .post(`${publicUrl(dog.alert.publicSlug)}/have-it`)
        .send({ note: 'Está comigo em casa' })
        .expect(201);
      const trail = await http()
        .get(`/v1/alerts/${dog.alert.id}/sightings?order=seenAt`)
        .set(dog.owner.auth)
        .expect(200);
      const item = (
        trail.body.items as { id: string; locationProvided: boolean }[]
      ).find((i) => i.id === body.id);
      expect(item).toMatchObject({ locationProvided: false, location: spot });
    });

    it('GET /public/alerts/:slug/poster.pdf renders the poster of ACTIVE alerts only', async () => {
      const dog = await lostDog(remoteSpot());
      const res = await http()
        .get(`${publicUrl(dog.alert.publicSlug)}/poster.pdf`)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe(
        `inline; filename="patudos-${dog.alert.publicSlug}.pdf"`,
      );
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

      await http()
        .post(`/v1/alerts/${dog.alert.id}/found`)
        .set(dog.owner.auth)
        .send({})
        .expect(200);
      await http()
        .get(`${publicUrl(dog.alert.publicSlug)}/poster.pdf`)
        .expect(404);
    });

    it('anonymous sightings count towards the public page', async () => {
      const dog = await lostDog(remoteSpot());
      await createPublicSighting(app, dog.alert.publicSlug);
      await createPublicSighting(app, dog.alert.publicSlug);
      const page = publicAlertSchema.parse(
        (await http().get(publicUrl(dog.alert.publicSlug)).expect(200)).body,
      );
      expect(page.sightingsCount).toBe(2);
      expect(page.sightings.map((s) => s.reporter)).toEqual([null, null]);
    });
  });
});
