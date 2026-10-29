import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  ALERT_ERROR_CODES,
  alertPageSchema,
  alertSchema,
  markAlertFoundResponseSchema,
  postSchema,
  reportSchema,
  sightingPageSchema,
  sightingSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { haversineM, type LatLng } from '../src/common/geo.js';
import { SIGHTING_TRAIL_MAX } from '../src/alerts/sightings.service.js';
import {
  MATCHING_HOOK,
  type MatchingHook,
} from '../src/matching/matching-hook.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createReadyPhotoRow,
  createTestAlert,
  createTestAnimal,
  createTestSighting,
  makeAdmin,
  minutesAgo,
  registerUser,
  remoteSpot,
  TEST_PASSWORD,
  type TestUser,
  uploadTestPhoto,
} from './helpers.js';

const PORTO: LatLng = { lat: 41.1579, lng: -8.6291 };
const LISBOA: LatLng = { lat: 38.7223, lng: -9.1393 };

/** A point `metres` north of `p` (1° of latitude ≈ 111.32 km). */
const north = (p: LatLng, metres: number): LatLng => ({
  lat: p.lat + metres / 111_320,
  lng: p.lng,
});

describe('alerts & sightings (e2e)', () => {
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

  /** An owner with an animal that has two READY photos (DB rows, no MinIO objects). */
  async function ownerWithAnimal(name = 'Bolinhas') {
    const owner = await registerUser(app, { displayName: 'Dona' });
    const p1 = await createReadyPhotoRow(app, owner.user.id);
    const p2 = await createReadyPhotoRow(app, owner.user.id);
    const animal = await createTestAnimal(app, owner.auth, {
      name,
      photoIds: [p1, p2],
      distinctiveMarks: 'Mancha branca no peito',
      microchip: '620098100123456',
    });
    return { owner, animal, photoIds: [p1, p2] };
  }

  const getAlert = (id: string, auth?: TestUser['auth']) => {
    const req = http().get(`/v1/alerts/${id}`);
    return auth ? req.set(auth) : req;
  };

  // ---------- create ----------

  describe('POST /alerts', () => {
    it('creates an alert with the animal photos in order and a frozen snapshot', async () => {
      const { owner, animal, photoIds } =
        await ownerWithAnimal('Pérola Açores');
      const lastSeenAt = minutesAgo(90);
      const res = await http()
        .post('/v1/alerts')
        .set(owner.auth)
        .send({
          animalId: animal.id,
          lastSeenAt,
          lastSeenLocation: PORTO,
          description: '  Fugiu no Parque da Cidade  ',
          rewardCents: 5000,
        })
        .expect(201);
      const alert = alertSchema.parse(res.body);

      expect(alert).toMatchObject({
        status: 'ACTIVE',
        lastSeenAt: new Date(lastSeenAt).toISOString(),
        lastSeenLocation: PORTO,
        description: 'Fugiu no Parque da Cidade',
        rewardCents: 5000,
        isMine: true,
        sightingsCount: 0,
        matchesCount: 0,
        resolvedAt: null,
      });
      expect(alert.publicSlug).toMatch(/^perola-acores-[a-z0-9]{6}$/);
      expect(alert.shareUrl).toBe(
        `http://localhost:3001/a/${alert.publicSlug}`,
      );
      expect(alert.photos.map((p) => p.id)).toEqual(photoIds);
      expect(alert.animal).toMatchObject({
        id: animal.id,
        name: 'Pérola Açores',
        species: 'DOG',
        distinctiveMarks: 'Mancha branca no peito',
      });
      expect(alert.owner.id).toBe(owner.user.id);
      expect(JSON.stringify(res.body)).not.toContain('620098100123456');

      const row = await prisma.lostAlert.findUniqueOrThrow({
        where: { id: alert.id },
      });
      expect(row.snapshot).toEqual({
        species: 'DOG',
        size: 'MEDIUM',
        colors: ['BLACK', 'WHITE'],
        sex: 'MALE',
        name: 'Pérola Açores',
      });

      // The snapshot is frozen: editing the animal later does not change it.
      await http()
        .patch(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .send({ size: 'LARGE' })
        .expect(200);
      const again = await prisma.lostAlert.findUniqueOrThrow({
        where: { id: alert.id },
      });
      expect((again.snapshot as { size: string }).size).toBe('MEDIUM');
    });

    it('allows an animal without photos (alert with zero photos)', async () => {
      const owner = await registerUser(app);
      const animal = await createTestAnimal(app, owner.auth);
      const alert = await createTestAlert(app, owner.auth, animal.id);
      expect(alertSchema.parse(alert).photos).toEqual([]);
    });

    it('replays an Idempotency-Key: 201 then 200 with the same alert, body ignored, one row', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const key = randomUUID();
      const first = await http()
        .post('/v1/alerts')
        .set(owner.auth)
        .set('Idempotency-Key', key)
        .send({
          animalId: animal.id,
          lastSeenAt: minutesAgo(),
          lastSeenLocation: PORTO,
        })
        .expect(201);
      const replay = await http()
        .post('/v1/alerts')
        .set(owner.auth)
        .set('Idempotency-Key', key)
        .send({
          animalId: animal.id,
          lastSeenAt: minutesAgo(10),
          lastSeenLocation: LISBOA,
          description: 'different',
        })
        .expect(200);
      expect(replay.body.id).toBe(first.body.id);
      expect(replay.body.lastSeenLocation).toEqual(PORTO);
      expect(replay.body.description).toBeNull();
      expect(
        await prisma.lostAlert.count({ where: { animalId: animal.id } }),
      ).toBe(1);
    });

    it('rejects a second ACTIVE alert for the same animal (422 ALERT_ALREADY_ACTIVE)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      await createTestAlert(app, owner.auth, animal.id);
      const res = await http()
        .post('/v1/alerts')
        .set(owner.auth)
        .send({
          animalId: animal.id,
          lastSeenAt: minutesAgo(),
          lastSeenLocation: PORTO,
        })
        .expect(422);
      expect(res.body.code).toBe('ALERT_ALREADY_ACTIVE');
    });

    it('two concurrent POSTs for the same animal without keys: one 201, one 422, one ACTIVE row', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const post = () =>
        http().post('/v1/alerts').set(owner.auth).send({
          animalId: animal.id,
          lastSeenAt: minutesAgo(),
          lastSeenLocation: PORTO,
        });
      const results = await Promise.all([post(), post()]);
      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 422]);
      expect(results.find((r) => r.status === 422)!.body.code).toBe(
        'ALERT_ALREADY_ACTIVE',
      );
      expect(
        await prisma.lostAlert.count({
          where: { animalId: animal.id, status: 'ACTIVE' },
        }),
      ).toBe(1);
    });

    it('the database itself refuses a second ACTIVE alert for an animal (partial unique index)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const row = {
        animalId: animal.id,
        ownerId: owner.user.id,
        lastSeenAt: new Date(),
        snapshot: {},
      };
      await expect(
        prisma.lostAlert.create({
          data: { ...row, publicSlug: `dup-${randomUUID()}` },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      // Resolved alerts do not count.
      await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect(200);
      await prisma.lostAlert.create({
        data: { ...row, publicSlug: `ok-${randomUUID()}`, status: 'FOUND' },
      });
      await createTestAlert(app, owner.auth, animal.id);
    });

    it('answers 404 ANIMAL_NOT_FOUND for someone else’s animal', async () => {
      const { animal } = await ownerWithAnimal();
      const stranger = await registerUser(app);
      const res = await http()
        .post('/v1/alerts')
        .set(stranger.auth)
        .send({
          animalId: animal.id,
          lastSeenAt: minutesAgo(),
          lastSeenLocation: PORTO,
        })
        .expect(404);
      expect(res.body.code).toBe('ANIMAL_NOT_FOUND');
    });

    it('validates the body (422 with the field list)', async () => {
      const owner = await registerUser(app);
      const res = await http()
        .post('/v1/alerts')
        .set(owner.auth)
        .send({
          animalId: 'nope',
          lastSeenAt: 'yesterday',
          lastSeenLocation: { lat: 100 },
          description: 'x'.repeat(1001),
          rewardCents: -1,
        })
        .expect(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      const fields = (res.body.details as { field: string }[])
        .map((d) => d.field)
        .sort();
      expect(fields).toEqual(
        [
          'animalId',
          'description',
          'lastSeenAt',
          'lastSeenLocation.lat',
          'lastSeenLocation.lng',
          'rewardCents',
        ].sort(),
      );
      await http().post('/v1/alerts').send({}).expect(401);
    });

    it('rejects lastSeenAt in the future (422 LAST_SEEN_IN_FUTURE) or too old (422 tooOld)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const future = await http()
        .post('/v1/alerts')
        .set(owner.auth)
        .send({
          animalId: animal.id,
          lastSeenAt: new Date(Date.now() + 10 * 60_000).toISOString(),
          lastSeenLocation: PORTO,
        })
        .expect(422);
      expect(future.body.code).toBe('LAST_SEEN_IN_FUTURE');

      const old = await http()
        .post('/v1/alerts')
        .set(owner.auth)
        .send({
          animalId: animal.id,
          lastSeenAt: new Date(Date.now() - 400 * 86_400_000).toISOString(),
          lastSeenLocation: PORTO,
        })
        .expect(422);
      expect(old.body).toMatchObject({
        code: 'VALIDATION_ERROR',
        details: [{ field: 'lastSeenAt', constraints: ['tooOld'] }],
      });

      // Two minutes ahead (clock skew) is tolerated.
      await createTestAlert(app, owner.auth, animal.id, {
        lastSeenAt: new Date(Date.now() + 2 * 60_000).toISOString(),
      });
    });

    it('notifies nearby alert zones and runs the matching hook after the response', async () => {
      const hook = app.get<MatchingHook>(MATCHING_HOOK);
      const spy = vi.spyOn(hook, 'runForAlert');
      const neighbour = await registerUser(app);
      await http()
        .put('/v1/me/alert-zone')
        .set(neighbour.auth)
        .send({ location: north(PORTO, 1000), radiusM: 5000, enabled: true })
        .expect(200);
      const { owner, animal } = await ownerWithAnimal('Farrusco');
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenLocation: PORTO,
      });
      await flushBackgroundJobs();

      expect(spy).toHaveBeenCalledWith(alert.id);
      spy.mockRestore();
      const notes = await prisma.notification.findMany({
        where: { userId: neighbour.user.id, type: 'ALERT_NEARBY' },
      });
      expect(notes).toHaveLength(1);
      expect(notes[0]!.payload).toMatchObject({
        alertId: alert.id,
        animalName: 'Farrusco',
        species: 'DOG',
      });
      expect(
        await prisma.notification.count({
          where: { userId: owner.user.id, type: 'ALERT_NEARBY' },
        }),
      ).toBe(0);
    });
  });

  // ---------- read ----------

  describe('GET /alerts/:id', () => {
    it('owner sees matchesCount; others and anonymous see 0 and no private fields', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const finder = await registerUser(app);
      const found = await prisma.foundReport.create({
        data: {
          reporterId: finder.user.id,
          species: 'DOG',
          size: 'MEDIUM',
          colors: ['BLACK'],
          sex: 'MALE',
          custody: 'WITH_ME',
          foundAt: new Date(),
        },
      });
      await prisma.match.create({
        data: {
          alertId: alert.id,
          foundReportId: found.id,
          strategy: 'rules-v1',
          score: 80,
          reasons: [],
        },
      });

      const mine = alertSchema.parse(
        (await getAlert(alert.id, owner.auth).expect(200)).body,
      );
      expect(mine).toMatchObject({ isMine: true, matchesCount: 1 });

      const other = await registerUser(app);
      for (const res of [
        await getAlert(alert.id, other.auth).expect(200),
        await getAlert(alert.id).expect(200),
      ]) {
        const dto = alertSchema.parse(res.body);
        expect(dto).toMatchObject({ isMine: false, matchesCount: 0 });
        expect(dto.lastSeenLocation).toEqual(PORTO);
        const raw = JSON.stringify(res.body);
        for (const leak of [
          'microchip',
          'qrToken',
          'email',
          'clientRequestId',
          'snapshot',
          '620098100123456',
        ])
          expect(raw).not.toContain(leak);
      }
    });

    it('tells the owner how many people nearby were notified (notifiedCount)', async () => {
      const spot = remoteSpot();
      const { owner, animal } = await ownerWithAnimal();
      for (let i = 0; i < 2; i++) {
        const neighbour = await registerUser(app);
        await http()
          .put('/v1/me/alert-zone')
          .set(neighbour.auth)
          .send({ location: spot, radiusM: 5000 })
          .expect(200);
      }
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenLocation: spot,
      });
      // Counted after the response.
      expect(alert.notifiedCount).toBeNull();
      await flushBackgroundJobs();
      const own = alertSchema.parse(
        (await getAlert(alert.id, owner.auth).expect(200)).body,
      );
      expect(own.notifiedCount).toBe(2);
      // Owner-only.
      const other = await registerUser(app);
      expect(
        (await getAlert(alert.id, other.auth).expect(200)).body.notifiedCount,
      ).toBeNull();

      // Nobody's zone covers the spot: 0, not null.
      const lonely = await ownerWithAnimal('Sozinho');
      const alone = await createTestAlert(
        app,
        lonely.owner.auth,
        lonely.animal.id,
        {
          lastSeenLocation: remoteSpot(),
        },
      );
      await flushBackgroundJobs();
      expect(
        (await getAlert(alone.id, lonely.owner.auth).expect(200)).body
          .notifiedCount,
      ).toBe(0);
    });

    it('a FOUND alert is read-only for others: no exact point, no reward, no writes', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        rewardCents: 5000,
      });
      await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({})
        .expect(200);
      const other = await registerUser(app);
      for (const res of [
        await getAlert(alert.id, other.auth).expect(200),
        await getAlert(alert.id).expect(200),
      ]) {
        const dto = alertSchema.parse(res.body);
        expect(dto).toMatchObject({
          status: 'FOUND',
          isMine: false,
          lastSeenLocation: null,
          rewardCents: null,
        });
      }
      // The owner still sees everything.
      const own = alertSchema.parse(
        (await getAlert(alert.id, owner.auth).expect(200)).body,
      );
      expect(own).toMatchObject({ lastSeenLocation: PORTO, rewardCents: 5000 });
      // Writes, the sightings list and new chats stay ACTIVE-only.
      await http()
        .post(`/v1/alerts/${alert.id}/sightings`)
        .set(other.auth)
        .send({ seenAt: minutesAgo(5), location: PORTO })
        .expect(422);
      await http()
        .get(`/v1/alerts/${alert.id}/sightings`)
        .set(other.auth)
        .expect(404);
      await http()
        .post('/v1/conversations')
        .set(other.auth)
        .send({ contextType: 'ALERT', contextId: alert.id })
        .expect(404);
      // Blocked either way: still 404.
      await http()
        .post(`/v1/users/${other.user.id}/block`)
        .set(owner.auth)
        .expect(204);
      await getAlert(alert.id, other.auth).expect(404);
    });

    it('a CANCELLED alert is 404 for others and 200 for the owner; unknown ids are 404', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect(200);
      const other = await registerUser(app);
      expect((await getAlert(alert.id, other.auth).expect(404)).body.code).toBe(
        'ALERT_NOT_FOUND',
      );
      await getAlert(alert.id).expect(404);
      expect(
        (await getAlert(alert.id, owner.auth).expect(200)).body.status,
      ).toBe('CANCELLED');
      await getAlert(randomUUID()).expect(404);
      await getAlert('not-a-uuid').expect(404);
    });

    it('hides the alert of a user blocked either way', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const blocker = await registerUser(app);
      await http()
        .post(`/v1/users/${owner.user.id}/block`)
        .set(blocker.auth)
        .expect(204);
      await getAlert(alert.id, blocker.auth).expect(404);
    });
  });

  // ---------- nearby ----------

  describe('GET /alerts/nearby', () => {
    it('lists ACTIVE alerts inside the radius with distanceKm, hides blocked owners and walks the cursor', async () => {
      // A random spot in the interior so rows from other tests / runs don't interfere.
      const base: LatLng = {
        lat: 39.5 + Math.random() * 0.5,
        lng: -7.9 + Math.random() * 0.5,
      };
      const near = north(base, 2340);
      const a = await ownerWithAnimal('Perto');
      const nearAlert = await createTestAlert(app, a.owner.auth, a.animal.id, {
        lastSeenLocation: near,
      });
      const b = await ownerWithAnimal('Aqui');
      const hereAlert = await createTestAlert(app, b.owner.auth, b.animal.id, {
        lastSeenLocation: base,
      });
      const c = await ownerWithAnimal('Longe');
      const farAlert = await createTestAlert(app, c.owner.auth, c.animal.id, {
        lastSeenLocation: LISBOA,
      });
      const d = await ownerWithAnimal('Cancelado');
      const cancelled = await createTestAlert(app, d.owner.auth, d.animal.id, {
        lastSeenLocation: base,
      });
      await http()
        .post(`/v1/alerts/${cancelled.id}/cancel`)
        .set(d.owner.auth)
        .expect(200);

      const viewer = await registerUser(app);
      const qs = (extra: Record<string, string> = {}) =>
        new URLSearchParams({
          lat: String(base.lat),
          lng: String(base.lng),
          radiusKm: '5',
          ...extra,
        });

      const page = alertPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/nearby?${qs()}`)
            .set(viewer.auth)
            .expect(200)
        ).body,
      );
      const ids = page.items.map((i) => i.id);
      expect(ids).toContain(nearAlert.id);
      expect(ids).toContain(hereAlert.id);
      expect(ids).not.toContain(farAlert.id);
      expect(ids).not.toContain(cancelled.id);
      // Newest first.
      expect(ids.indexOf(hereAlert.id)).toBeLessThan(ids.indexOf(nearAlert.id));
      const nearItem = page.items.find((i) => i.id === nearAlert.id)!;
      expect(Number.isInteger(nearItem.distanceKm! * 10)).toBe(true);
      expect(
        Math.abs(nearItem.distanceKm! - haversineM(base, near) / 1000),
      ).toBeLessThanOrEqual(0.06);
      expect(page.items.find((i) => i.id === hereAlert.id)!.distanceKm).toBe(0);

      // A 1 km radius leaves the 2.34 km alert out.
      const small = alertPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/nearby?${qs({ radiusKm: '1' })}`)
            .expect(200)
        ).body,
      );
      expect(small.items.map((i) => i.id)).toContain(hereAlert.id);
      expect(small.items.map((i) => i.id)).not.toContain(nearAlert.id);

      // Blocked owner disappears for the blocker.
      await http()
        .post(`/v1/users/${b.owner.user.id}/block`)
        .set(viewer.auth)
        .expect(204);
      const afterBlock = alertPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/nearby?${qs()}`)
            .set(viewer.auth)
            .expect(200)
        ).body,
      );
      expect(afterBlock.items.map((i) => i.id)).not.toContain(hereAlert.id);

      // Cursor walk with limit 1 (anonymous) visits every alert once, newest first.
      const walked: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res = await http()
          .get(
            `/v1/alerts/nearby?${qs({ limit: '1', ...(cursor ? { cursor } : {}) })}`,
          )
          .expect(200);
        const p = alertPageSchema.parse(res.body);
        expect(p.items.length).toBeLessThanOrEqual(1);
        walked.push(...p.items.map((i) => i.id));
        cursor = p.nextCursor;
        if (++pages > 100) throw new Error('cursor never ended');
      } while (cursor);
      expect(new Set(walked).size).toBe(walked.length);
      const mine = walked.filter((id) =>
        [hereAlert.id, nearAlert.id].includes(id),
      );
      expect(mine).toEqual([hereAlert.id, nearAlert.id]);
    });

    it('validates the query (radiusKm above 50 → 422)', async () => {
      await http()
        .get('/v1/alerts/nearby?lat=41&lng=-8&radiusKm=51')
        .expect(422);
      await http().get('/v1/alerts/nearby').expect(422);
    });
  });

  // ---------- owner actions ----------

  describe('owner actions', () => {
    it('PATCH updates an ACTIVE alert for the owner; others get 404', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const other = await registerUser(app);
      await http()
        .patch(`/v1/alerts/${alert.id}`)
        .set(other.auth)
        .send({ description: 'hack' })
        .expect(404);

      const moved = north(PORTO, 500);
      const res = await http()
        .patch(`/v1/alerts/${alert.id}`)
        .set(owner.auth)
        .send({
          description: 'Tem coleira vermelha',
          rewardCents: null,
          lastSeenLocation: moved,
        })
        .expect(200);
      expect(alertSchema.parse(res.body)).toMatchObject({
        description: 'Tem coleira vermelha',
        rewardCents: null,
        lastSeenLocation: moved,
      });

      const future = await http()
        .patch(`/v1/alerts/${alert.id}`)
        .set(owner.auth)
        .send({ lastSeenAt: new Date(Date.now() + 3_600_000).toISOString() })
        .expect(422);
      expect(future.body.code).toBe('LAST_SEEN_IN_FUTURE');

      await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect(200);
      const closed = await http()
        .patch(`/v1/alerts/${alert.id}`)
        .set(owner.auth)
        .send({ description: 'late' })
        .expect(422);
      expect(closed.body.code).toBe('ALERT_NOT_ACTIVE');
    });

    it('found → FOUND with resolvedAt; only once; not for others', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const other = await registerUser(app);
      await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(other.auth)
        .send({})
        .expect(404);

      const res = await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({})
        .expect(200);
      const body = markAlertFoundResponseSchema.parse(res.body);
      expect(body.reunionPostId).toBeNull();
      expect(body.alert.status).toBe('FOUND');
      expect(body.alert.resolvedAt).not.toBeNull();

      const again = await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({})
        .expect(422);
      expect(again.body.code).toBe('ALERT_NOT_ACTIVE');

      // A new alert for the same animal is allowed once the previous one is resolved.
      await createTestAlert(app, owner.auth, animal.id);
    });

    it('found with createPost publishes a REUNION post with the alert photos', async () => {
      const { owner, animal, photoIds } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const res = await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({ createPost: true, caption: '  Já está em casa!  ' })
        .expect(200);
      const { reunionPostId } = markAlertFoundResponseSchema.parse(res.body);
      expect(reunionPostId).not.toBeNull();

      const other = await registerUser(app);
      const post = postSchema.parse(
        (
          await http()
            .get(`/v1/posts/${reunionPostId}`)
            .set(other.auth)
            .expect(200)
        ).body,
      );
      expect(post).toMatchObject({
        type: 'REUNION',
        visibility: 'PUBLIC',
        caption: 'Já está em casa!',
      });
      expect(post.photos.map((p) => p.id)).toEqual(photoIds);
      expect(post.animals.map((a) => a.id)).toEqual([animal.id]);
      const row = await prisma.post.findUniqueOrThrow({
        where: { id: reunionPostId! },
      });
      expect(row.alertId).toBe(alert.id);
      const refreshed = await prisma.animal.findUniqueOrThrow({
        where: { id: animal.id },
      });
      expect(refreshed.postsCount).toBe(1);
    });

    it('cancel: ACTIVE → CANCELLED once; others 404', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const other = await registerUser(app);
      await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(other.auth)
        .expect(404);
      const res = await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect(200);
      expect(alertSchema.parse(res.body)).toMatchObject({
        status: 'CANCELLED',
      });
      expect(res.body.resolvedAt).not.toBeNull();
      const again = await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect(422);
      expect(again.body.code).toBe('ALERT_NOT_ACTIVE');
    });

    it('GET /me/alerts lists every status, filters by status and paginates', async () => {
      const owner = await registerUser(app);
      const animals = await Promise.all(
        [1, 2, 3].map((i) =>
          createTestAnimal(app, owner.auth, { name: `Animal ${i}` }),
        ),
      );
      const active = await createTestAlert(app, owner.auth, animals[0]!.id);
      const cancelled = await createTestAlert(app, owner.auth, animals[1]!.id);
      const found = await createTestAlert(app, owner.auth, animals[2]!.id);
      await http()
        .post(`/v1/alerts/${cancelled.id}/cancel`)
        .set(owner.auth)
        .expect(200);
      await http()
        .post(`/v1/alerts/${found.id}/found`)
        .set(owner.auth)
        .send({})
        .expect(200);
      // Someone else's alert never shows up.
      const other = await ownerWithAnimal();
      await createTestAlert(app, other.owner.auth, other.animal.id);

      const all = alertPageSchema.parse(
        (await http().get('/v1/me/alerts').set(owner.auth).expect(200)).body,
      );
      expect(all.items.map((a) => a.id)).toEqual([
        found.id,
        cancelled.id,
        active.id,
      ]);
      expect(all.items.every((a) => a.isMine)).toBe(true);

      const onlyCancelled = alertPageSchema.parse(
        (
          await http()
            .get('/v1/me/alerts?status=CANCELLED')
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(onlyCancelled.items.map((a) => a.id)).toEqual([cancelled.id]);

      const first = alertPageSchema.parse(
        (await http().get('/v1/me/alerts?limit=2').set(owner.auth).expect(200))
          .body,
      );
      expect(first.items).toHaveLength(2);
      const second = alertPageSchema.parse(
        (
          await http()
            .get(`/v1/me/alerts?limit=2&cursor=${first.nextCursor}`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(second.items.map((a) => a.id)).toEqual([active.id]);
      expect(second.nextCursor).toBeNull();

      await http().get('/v1/me/alerts?status=LOST').set(owner.auth).expect(422);
      await http().get('/v1/me/alerts').expect(401);
    });
  });

  // ---------- sightings ----------

  describe('sightings', () => {
    it('deleting the reporter account erases their note and exact point; the sighting stays on the public point', async () => {
      const { owner, animal } = await ownerWithAnimal('Apagado');
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const witness = await registerUser(app);
      const exact = north(PORTO, 600);
      const created = await createTestSighting(app, witness.auth, alert.id, {
        location: exact,
        note: 'Moro no 3.º esquerdo, ligue 912345678',
      });
      const keeper = await registerUser(app);
      const kept = await createTestSighting(app, keeper.auth, alert.id, {
        location: exact,
        note: 'Outra testemunha',
      });

      await http()
        .delete('/v1/me')
        .set(witness.auth)
        .send({ password: TEST_PASSWORD })
        .expect(204);

      const row = await prisma.sighting.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(row).toMatchObject({
        reporterId: null,
        note: null,
        contactPhone: null,
        ipHash: null,
      });
      const [geo] = await prisma.$queryRaw<{ same: boolean }[]>`
        SELECT ST_Equals(location::geometry, "publicLocation"::geometry) AS same
        FROM "Sighting" WHERE id = ${created.id}::uuid`;
      expect(geo!.same).toBe(true);

      const own = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/sightings`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      const erased = own.items.find((i) => i.id === created.id)!;
      expect(erased).toMatchObject({ note: null, reporter: null });
      expect(haversineM(erased.location, exact)).toBeGreaterThan(50);
      // Other people's sightings keep everything.
      const other = own.items.find((i) => i.id === kept.id)!;
      expect(other.note).toBe('Outra testemunha');
      expect(haversineM(other.location, exact)).toBeLessThan(1);
    });

    it('the owner cannot report a sighting on their own alert (422)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const res = await http()
        .post(`/v1/alerts/${alert.id}/sightings`)
        .set(owner.auth)
        .send({ seenAt: minutesAgo(5), location: PORTO })
        .expect(422);
      expect(res.body.code).toBe('CANNOT_SIGHT_OWN_ALERT');
    });

    it('bounds seenAt: at most 5 min ahead (SEEN_AT_IN_FUTURE) and not over 7 days before lastSeenAt (SEEN_AT_BEFORE_LOSS)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const lastSeenAt = Date.now() - 3 * 86_400_000;
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenAt: new Date(lastSeenAt).toISOString(),
      });
      const sighter = await registerUser(app);
      const post = (seenAt: Date | string) =>
        http()
          .post(`/v1/alerts/${alert.id}/sightings`)
          .set(sighter.auth)
          .send({
            seenAt: typeof seenAt === 'string' ? seenAt : seenAt.toISOString(),
            location: PORTO,
          });

      for (const future of [
        new Date(Date.now() + 10 * 60_000),
        '2099-01-01T00:00:00.000Z',
      ]) {
        const res = await post(future).expect(422);
        expect(res.body.code).toBe(ALERT_ERROR_CODES.SEEN_AT_IN_FUTURE);
      }
      for (const before of [
        new Date(lastSeenAt - 8 * 86_400_000),
        '1970-01-01T00:00:00.000Z',
      ]) {
        const res = await post(before).expect(422);
        expect(res.body.code).toBe(ALERT_ERROR_CODES.SEEN_AT_BEFORE_LOSS);
      }
      expect(
        await prisma.sighting.count({ where: { alertId: alert.id } }),
      ).toBe(0);

      // Inside the tolerances: clock skew ahead, and days before the reported loss (the owner
      // published late; the alert form defaults lastSeenAt to "now").
      await post(new Date(Date.now() + 2 * 60_000)).expect(201);
      await post(new Date(lastSeenAt - 6 * 86_400_000)).expect(201);
      expect(
        await prisma.sighting.count({ where: { alertId: alert.id } }),
      ).toBe(2);
    });

    it('creates a sighting with a photo; the owner sees the exact point, everyone else a fuzzed one', async () => {
      const { owner, animal } = await ownerWithAnimal('Tareco');
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const witness = await registerUser(app, { displayName: 'Testemunha' });
      const photoId = await createReadyPhotoRow(app, witness.user.id);
      const exact = north(PORTO, 800);

      const created = sightingSchema.parse(
        await createTestSighting(app, witness.auth, alert.id, {
          location: exact,
          photoId,
          note: '  Junto à paragem  ',
        }),
      );
      expect(created).toMatchObject({
        alertId: alert.id,
        kind: 'SEEN',
        approximate: true,
        note: 'Junto à paragem',
      });
      expect(created.photo?.id).toBe(photoId);
      expect(created.reporter?.id).toBe(witness.user.id);
      expect(created).not.toHaveProperty('contactPhone');

      await flushBackgroundJobs();
      const notes = await prisma.notification.findMany({
        where: { userId: owner.user.id, type: 'SIGHTING' },
      });
      expect(notes).toHaveLength(1);
      expect(notes[0]!.payload).toEqual({
        alertId: alert.id,
        sightingId: created.id,
        animalName: 'Tareco',
      });

      const asOwner = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/sightings`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(asOwner.items).toHaveLength(1);
      expect(asOwner.items[0]).toMatchObject({
        id: created.id,
        approximate: false,
        location: exact,
        contactPhone: null,
      });

      const stranger = await registerUser(app);
      for (const auth of [witness.auth, stranger.auth, undefined]) {
        const req = http().get(`/v1/alerts/${alert.id}/sightings`);
        const res = await (auth ? req.set(auth) : req).expect(200);
        const page = sightingPageSchema.parse(res.body);
        const item = page.items[0]!;
        expect(item.approximate).toBe(true);
        expect(item).not.toHaveProperty('contactPhone');
        const d = haversineM(exact, item.location);
        expect(d).toBeGreaterThanOrEqual(95);
        expect(d).toBeLessThanOrEqual(305);
      }

      const count = alertSchema.parse(
        (await getAlert(alert.id, stranger.auth).expect(200)).body,
      );
      expect(count.sightingsCount).toBe(1);
    });

    it('kind HAVE_IT ("Está comigo"): HAVE_IT push, private to the owner, phone only for them', async () => {
      const { owner, animal } = await ownerWithAnimal('Pipoca');
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const finder = await registerUser(app, { displayName: 'Quem tem' });

      const bad = await http()
        .post(`/v1/alerts/${alert.id}/sightings`)
        .set(finder.auth)
        .send({
          seenAt: minutesAgo(1),
          location: PORTO,
          kind: 'HAVE_IT',
          contactPhone: 'liga-me',
        })
        .expect(422);
      expect(bad.body.details).toEqual([
        expect.objectContaining({ field: 'contactPhone' }),
      ]);
      await http()
        .post(`/v1/alerts/${alert.id}/sightings`)
        .set(finder.auth)
        .send({ seenAt: minutesAgo(1), location: PORTO, kind: 'LOST' })
        .expect(422);

      const created = sightingSchema.parse(
        await createTestSighting(app, finder.auth, alert.id, {
          location: PORTO,
          kind: 'HAVE_IT',
          contactPhone: '+351 913 000 111',
          note: 'Está comigo em casa',
        }),
      );
      expect(created.kind).toBe('HAVE_IT');
      expect(created).not.toHaveProperty('contactPhone');

      await flushBackgroundJobs();
      const notes = await prisma.notification.findMany({
        where: { userId: owner.user.id },
      });
      expect(notes.map((n) => n.type)).toEqual(['HAVE_IT']);
      expect(notes[0]!.payload).toEqual({
        alertId: alert.id,
        sightingId: created.id,
        animalName: 'Pipoca',
      });

      const asOwner = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/sightings`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(asOwner.items[0]).toMatchObject({
        id: created.id,
        kind: 'HAVE_IT',
        contactPhone: '+351913000111',
        reporter: expect.objectContaining({ id: finder.user.id }),
      });
      // Everyone else (the finder included) never lists it, and it is not counted.
      for (const auth of [finder.auth, undefined]) {
        const req = http().get(`/v1/alerts/${alert.id}/sightings`);
        const res = await (auth ? req.set(auth) : req).expect(200);
        expect(sightingPageSchema.parse(res.body).items).toEqual([]);
      }
      expect(
        alertSchema.parse(
          (await getAlert(alert.id, finder.auth).expect(200)).body,
        ).sightingsCount,
      ).toBe(0);

      // A plain sighting never keeps a phone.
      const seen = sightingSchema.parse(
        await createTestSighting(app, finder.auth, alert.id, {
          contactPhone: '+351 913 000 222',
        }),
      );
      const row = await prisma.sighting.findUniqueOrThrow({
        where: { id: seen.id },
      });
      expect(row).toMatchObject({ kind: 'SEEN', contactPhone: null });
    });

    it('rejects a photo that is not the reporter’s (404 PHOTO_NOT_FOUND)', async () => {
      const { owner, animal, photoIds } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const witness = await registerUser(app);
      const res = await http()
        .post(`/v1/alerts/${alert.id}/sightings`)
        .set(witness.auth)
        .send({ seenAt: minutesAgo(5), location: PORTO, photoId: photoIds[0] })
        .expect(404);
      expect(res.body.code).toBe('PHOTO_NOT_FOUND');
    });

    it('replays an Idempotency-Key (201 then 200, one row)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const witness = await registerUser(app);
      const key = randomUUID();
      const send = (note: string) =>
        http()
          .post(`/v1/alerts/${alert.id}/sightings`)
          .set(witness.auth)
          .set('Idempotency-Key', key)
          .send({ seenAt: minutesAgo(5), location: PORTO, note });
      const first = await send('primeiro').expect(201);
      const replay = await send('segundo').expect(200);
      expect(replay.body.id).toBe(first.body.id);
      expect(replay.body.note).toBe('primeiro');
      expect(
        await prisma.sighting.count({ where: { alertId: alert.id } }),
      ).toBe(1);
    });

    it('a key reused on another alert returns the original sighting (200), not a 500', async () => {
      const a = await ownerWithAnimal();
      const alertA = await createTestAlert(app, a.owner.auth, a.animal.id);
      const b = await ownerWithAnimal();
      const alertB = await createTestAlert(app, b.owner.auth, b.animal.id);
      const witness = await registerUser(app);
      const key = randomUUID();
      const body = { seenAt: minutesAgo(5), location: PORTO };
      const first = await http()
        .post(`/v1/alerts/${alertA.id}/sightings`)
        .set(witness.auth)
        .set('Idempotency-Key', key)
        .send(body)
        .expect(201);
      const reused = await http()
        .post(`/v1/alerts/${alertB.id}/sightings`)
        .set(witness.auth)
        .set('Idempotency-Key', key)
        .send(body)
        .expect(200);
      expect(reused.body).toMatchObject({
        id: first.body.id,
        alertId: alertA.id,
      });
      expect(
        await prisma.sighting.count({ where: { alertId: alertB.id } }),
      ).toBe(0);
    });

    it('an outbox replay after the alert was resolved still returns the original sighting (200)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const witness = await registerUser(app);
      const key = randomUUID();
      const send = () =>
        http()
          .post(`/v1/alerts/${alert.id}/sightings`)
          .set(witness.auth)
          .set('Idempotency-Key', key)
          .send({ seenAt: minutesAgo(5), location: PORTO });
      const first = await send().expect(201);
      await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({})
        .expect(200);
      const replay = await send().expect(200);
      expect(replay.body.id).toBe(first.body.id);
      // Without the key the resolved alert still refuses new sightings.
      await http()
        .post(`/v1/alerts/${alert.id}/sightings`)
        .set(witness.auth)
        .send({ seenAt: minutesAgo(5), location: PORTO })
        .expect(422);
    });

    it('404 when blocked either way, 422 on a resolved alert, 404 on an unknown alert', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const blocked = await registerUser(app);
      await http()
        .post(`/v1/users/${blocked.user.id}/block`)
        .set(owner.auth)
        .expect(204);
      const body = { seenAt: minutesAgo(5), location: PORTO };
      expect(
        (
          await http()
            .post(`/v1/alerts/${alert.id}/sightings`)
            .set(blocked.auth)
            .send(body)
            .expect(404)
        ).body.code,
      ).toBe('ALERT_NOT_FOUND');
      await http()
        .get(`/v1/alerts/${alert.id}/sightings`)
        .set(blocked.auth)
        .expect(404);

      const witness = await registerUser(app);
      await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({})
        .expect(200);
      expect(
        (
          await http()
            .post(`/v1/alerts/${alert.id}/sightings`)
            .set(witness.auth)
            .send(body)
            .expect(422)
        ).body.code,
      ).toBe('ALERT_NOT_ACTIVE');

      await http()
        .post(`/v1/alerts/${randomUUID()}/sightings`)
        .set(witness.auth)
        .send(body)
        .expect(404);
      await http()
        .post(`/v1/alerts/${alert.id}/sightings`)
        .send(body)
        .expect(401);
    });

    it('order=seenAt returns every sighting oldest first; the default is newest-created first with a cursor', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const witness = await registerUser(app);
      const s1 = await createTestSighting(app, witness.auth, alert.id, {
        seenAt: minutesAgo(10),
      });
      const s2 = await createTestSighting(app, witness.auth, alert.id, {
        seenAt: minutesAgo(50),
      });
      const s3 = await createTestSighting(app, witness.auth, alert.id, {
        seenAt: minutesAgo(30),
      });

      const trail = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/sightings?order=seenAt&limit=1`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(trail.items.map((s) => s.id)).toEqual([s2.id, s3.id, s1.id]);
      expect(trail.nextCursor).toBeNull();

      const first = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/sightings?limit=2`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(first.items.map((s) => s.id)).toEqual([s3.id, s2.id]);
      const second = sightingPageSchema.parse(
        (
          await http()
            .get(
              `/v1/alerts/${alert.id}/sightings?limit=2&cursor=${first.nextCursor}`,
            )
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(second.items.map((s) => s.id)).toEqual([s1.id]);
      expect(second.nextCursor).toBeNull();

      await http()
        .get(`/v1/alerts/${alert.id}/sightings?order=distance`)
        .expect(422);
    });
    it('order=seenAt returns the newest SIGHTING_TRAIL_MAX sightings, oldest first', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const total = SIGHTING_TRAIL_MAX + 1;
      // Bulk fixture straight in SQL (points included); i minutes ago → i = total is the oldest.
      await prisma.$executeRaw`
        INSERT INTO "Sighting" (id, "alertId", kind, "seenAt", location, "publicLocation")
        SELECT gen_random_uuid(), ${alert.id}::uuid, 'SEEN',
               (now() AT TIME ZONE 'UTC') - make_interval(mins => i),
               ST_SetSRID(ST_MakePoint(-8.6291, 41.1579), 4326)::geography,
               ST_SetSRID(ST_MakePoint(-8.6300, 41.1590), 4326)::geography
        FROM generate_series(1, ${total}::int) AS i`;
      const trail = sightingPageSchema.parse(
        (
          await http()
            .get(`/v1/alerts/${alert.id}/sightings?order=seenAt`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(trail.items).toHaveLength(SIGHTING_TRAIL_MAX);
      expect(trail.nextCursor).toBeNull();
      const times = trail.items.map((i) => Date.parse(i.seenAt));
      expect(times).toEqual([...times].sort((x, y) => x - y));
      // The oldest one is left out: the trail ends at the latest sighting.
      const newest = await prisma.sighting.findMany({
        where: { alertId: alert.id },
        orderBy: [{ seenAt: 'desc' }, { id: 'desc' }],
        take: SIGHTING_TRAIL_MAX,
        select: { id: true },
      });
      expect(trail.items.map((i) => i.id)).toEqual(
        newest.map((r) => r.id).reverse(),
      );
    });
  });

  // ---------- poster ----------

  describe('GET /alerts/:id/poster.pdf', () => {
    it('renders an A4 PDF for the owner; 404 for others', async () => {
      const owner = await registerUser(app);
      const photo = await uploadTestPhoto(app, owner.auth);
      const animal = await createTestAnimal(app, owner.auth, {
        name: 'Estrelinha',
        photoIds: [photo.id],
      });
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        rewardCents: 10000,
      });

      const res = await http()
        .get(`/v1/alerts/${alert.id}/poster.pdf`)
        .set(owner.auth)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toMatch(/^application\/pdf/);
      expect(res.headers['content-disposition']).toBe(
        `inline; filename="patudos-${alert.publicSlug}.pdf"`,
      );
      const pdf = res.body as Buffer;
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.length).toBeGreaterThan(5000);

      const other = await registerUser(app);
      await http()
        .get(`/v1/alerts/${alert.id}/poster.pdf`)
        .set(other.auth)
        .expect(404);
      await http().get(`/v1/alerts/${alert.id}/poster.pdf`).expect(401);
    });
  });

  // ---------- reports ----------

  describe('reports', () => {
    it('reports an alert and a sighting; the admin sees an excerpt; anonymous sightings cannot be reported', async () => {
      const admin = await registerUser(app, { displayName: 'Moderadora' });
      await makeAdmin(app, admin.user.id);
      const { owner, animal } = await ownerWithAnimal('Pintas');
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        description: 'Recompensa suspeita',
      });
      const witness = await registerUser(app);
      const sighting = await createTestSighting(app, witness.auth, alert.id, {
        note: 'Vi-o na praia',
      });
      const reporter = await registerUser(app);

      const alertReport = await http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({ targetType: 'ALERT', targetId: alert.id, reason: 'SCAM' })
        .expect(201);
      const sightingReport = await http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({
          targetType: 'SIGHTING',
          targetId: sighting.id,
          reason: 'SPAM',
        })
        .expect(201);

      const a = reportSchema.parse(
        (
          await http()
            .get(`/v1/admin/reports/${alertReport.body.id}`)
            .set(admin.auth)
            .expect(200)
        ).body,
      );
      expect(a.target?.excerpt).toBe('Pintas — Recompensa suspeita');
      expect(a.target?.user?.id).toBe(owner.user.id);

      const s = reportSchema.parse(
        (
          await http()
            .get(`/v1/admin/reports/${sightingReport.body.id}`)
            .set(admin.auth)
            .expect(200)
        ).body,
      );
      expect(s.target?.excerpt).toBe('Pintas — Vi-o na praia');
      expect(s.target?.user?.id).toBe(witness.user.id);

      // Owners cannot report their own alert; unknown targets are 404.
      await http()
        .post('/v1/reports')
        .set(owner.auth)
        .send({ targetType: 'ALERT', targetId: alert.id, reason: 'SPAM' })
        .expect(422);
      await http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({ targetType: 'ALERT', targetId: randomUUID(), reason: 'SPAM' })
        .expect(404);

      const anonymous = await prisma.sighting.create({
        data: { alertId: alert.id, seenAt: new Date(), ipHash: 'abc' },
      });
      const anon = await http()
        .post('/v1/reports')
        .set(reporter.auth)
        .send({
          targetType: 'SIGHTING',
          targetId: anonymous.id,
          reason: 'SPAM',
        })
        .expect(422);
      expect(anon.body.code).toBe('VALIDATION_ERROR');
    });
  });
});
