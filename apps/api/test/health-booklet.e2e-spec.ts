import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type INestApplication } from '@nestjs/common';
import {
  addDaysIso,
  type HealthEntry,
  healthEntryPageSchema,
  healthEntrySchema,
  healthSeriesKey,
  lisbonTodayIso,
  type OwnerAnimal,
  upcomingHealthPageSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { HealthRemindersService } from '../src/health-booklet/health-reminders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createReadyPhotoRow,
  createTestAnimal,
  registerUser,
  type TestUser,
} from './helpers.js';

const today = () => lisbonTodayIso(new Date());
const daysFromToday = (n: number) => addDaysIso(today(), n);

describe('health booklet (e2e)', () => {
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

  async function ownerWithAnimal(
    name = 'Bolinhas',
  ): Promise<{ owner: TestUser; animal: OwnerAnimal }> {
    const owner = await registerUser(app, { displayName: 'Dona da Saúde' });
    const animal = await createTestAnimal(app, owner.auth, { name });
    return { owner, animal };
  }

  async function addEntry(
    auth: TestUser['auth'],
    animalId: string,
    body: Record<string, unknown>,
  ): Promise<HealthEntry> {
    const res = await http()
      .post(`/v1/animals/${animalId}/health`)
      .set(auth)
      .send(body)
      .expect(201);
    return healthEntrySchema.parse(res.body);
  }

  const vaccine = (over: Record<string, unknown> = {}) => ({
    type: 'VACCINE',
    date: daysFromToday(-30),
    title: 'Raiva',
    nextDueAt: daysFromToday(335),
    ...over,
  });

  async function list(
    auth: TestUser['auth'],
    animalId: string,
    query = '',
  ): Promise<HealthEntry[]> {
    const res = await http()
      .get(`/v1/animals/${animalId}/health${query}`)
      .set(auth)
      .expect(200);
    return healthEntryPageSchema.parse(res.body).items;
  }

  const pendingOf = async (
    auth: TestUser['auth'],
    animalId: string,
  ): Promise<Map<string, boolean>> =>
    new Map((await list(auth, animalId)).map((e) => [e.id, e.pending]));

  describe('CRUD', () => {
    it('creates, reads, updates and deletes an entry of every type, with only DTO fields', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const bodies: Record<string, unknown>[] = [
        vaccine({ notes: '  Lote 123  ' }),
        {
          type: 'DEWORMING_INTERNAL',
          date: daysFromToday(-10),
          title: 'Milbemax',
          nextDueAt: daysFromToday(80),
        },
        {
          type: 'DEWORMING_EXTERNAL',
          date: daysFromToday(-5),
          title: 'Pipeta',
          nextDueAt: daysFromToday(25),
        },
        { type: 'VET_VISIT', date: daysFromToday(-60), title: 'Revisão' },
        {
          type: 'MEDICATION',
          date: daysFromToday(-2),
          title: 'Antibiótico',
          nextDueAt: daysFromToday(5),
        },
        { type: 'WEIGHT', date: today(), weightKg: 12.4 },
      ];
      for (const body of bodies) {
        const created = await addEntry(owner.auth, animal.id, body);
        expect(Object.keys(created).sort()).toEqual(
          [
            'animalId',
            'createdAt',
            'date',
            'id',
            'nextDueAt',
            'notes',
            'pending',
            'title',
            'type',
            'updatedAt',
            'weightKg',
          ].sort(),
        );
        expect(created).toMatchObject({
          animalId: animal.id,
          type: body.type,
          date: body.date,
          nextDueAt: body.nextDueAt ?? null,
          pending: Boolean(body.nextDueAt),
        });
      }
      const items = await list(owner.auth, animal.id);
      expect(items).toHaveLength(6);
      const weight = items.find((e) => e.type === 'WEIGHT')!;
      expect(weight).toMatchObject({ title: null, weightKg: 12.4 });
      const rabies = items.find((e) => e.title === 'Raiva')!;
      expect(rabies.notes).toBe('Lote 123');

      const one = await http()
        .get(`/v1/animals/${animal.id}/health/${rabies.id}`)
        .set(owner.auth)
        .expect(200);
      expect(healthEntrySchema.strict().parse(one.body)).toEqual(rabies);

      const patched = await http()
        .patch(`/v1/animals/${animal.id}/health/${rabies.id}`)
        .set(owner.auth)
        .send({ title: 'Raiva (reforço)', notes: null })
        .expect(200);
      expect(patched.body).toMatchObject({
        title: 'Raiva (reforço)',
        notes: null,
        date: rabies.date,
        nextDueAt: rabies.nextDueAt,
      });
      const patchedWeight = await http()
        .patch(`/v1/animals/${animal.id}/health/${weight.id}`)
        .set(owner.auth)
        .send({ weightKg: 12.35 })
        .expect(200);
      expect(patchedWeight.body.weightKg).toBe(12.35);

      await http()
        .delete(`/v1/animals/${animal.id}/health/${rabies.id}`)
        .set(owner.auth)
        .expect(204);
      await http()
        .get(`/v1/animals/${animal.id}/health/${rabies.id}`)
        .set(owner.auth)
        .expect(404)
        .expect((r) => expect(r.body.code).toBe('HEALTH_ENTRY_NOT_FOUND'));
      expect(await list(owner.auth, animal.id)).toHaveLength(5);
    });

    it('ignores `type` on PATCH', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const entry = await addEntry(owner.auth, animal.id, vaccine());
      const res = await http()
        .patch(`/v1/animals/${animal.id}/health/${entry.id}`)
        .set(owner.auth)
        .send({ type: 'WEIGHT', notes: 'nota' })
        .expect(200);
      expect(res.body).toMatchObject({ type: 'VACCINE', notes: 'nota' });
    });
  });

  describe('validation', () => {
    const fieldsOf = (res: request.Response) =>
      (res.body.details as { field: string; constraints: string[] }[]).map(
        (d) => `${d.field}:${d.constraints.join(',')}`,
      );

    it('applies the per-type rules (422 VALIDATION_ERROR with details)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const cases: [Record<string, unknown>, string][] = [
        [{ type: 'WEIGHT', date: today() }, 'weightKg:required'],
        [{ type: 'WEIGHT', date: today(), weightKg: 0.04 }, 'weightKg:range'],
        [{ type: 'WEIGHT', date: today(), weightKg: 150.01 }, 'weightKg:range'],
        [
          { type: 'WEIGHT', date: today(), weightKg: 12.345 },
          'weightKg:decimals',
        ],
        [
          { type: 'WEIGHT', date: today(), weightKg: 3, title: 'x' },
          'title:mustBeEmpty',
        ],
        [
          {
            type: 'WEIGHT',
            date: today(),
            weightKg: 3,
            nextDueAt: daysFromToday(30),
          },
          'nextDueAt:mustBeEmpty',
        ],
        [vaccine({ title: undefined }), 'title:required'],
        [vaccine({ title: '   ' }), 'title:required'],
        [vaccine({ title: 'x'.repeat(81) }), 'title:maxLength'],
        [vaccine({ weightKg: 3 }), 'weightKg:mustBeEmpty'],
        [vaccine({ date: '1999-12-31' }), 'date:range'],
        [
          vaccine({ date: daysFromToday(2), nextDueAt: null }),
          'date:notFuture',
        ],
        [vaccine({ date: '2026-02-30' }), 'date:required'],
        [vaccine({ nextDueAt: daysFromToday(-30) }), 'nextDueAt:afterDate'],
        [
          vaccine({ nextDueAt: addDaysIso(daysFromToday(-30), 3653 + 3) }),
          'nextDueAt:tooFar',
        ],
        [vaccine({ notes: 'x'.repeat(1001) }), 'notes:maxLength'],
      ];
      for (const [body, expected] of cases) {
        const res = await http()
          .post(`/v1/animals/${animal.id}/health`)
          .set(owner.auth)
          .send(body)
          .expect(422);
        expect(res.body.code, expected).toBe('VALIDATION_ERROR');
        expect(fieldsOf(res), expected).toContain(expected);
      }
      // Wrong JSON types are rejected by the DTO, also as VALIDATION_ERROR.
      const bad = await http()
        .post(`/v1/animals/${animal.id}/health`)
        .set(owner.auth)
        .send({ type: 'SURGERY', date: today(), title: 'x' })
        .expect(422);
      expect(bad.body.code).toBe('VALIDATION_ERROR');
      expect(await list(owner.auth, animal.id)).toEqual([]);
    });

    it('validates the merged entry on PATCH', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const entry = await addEntry(owner.auth, animal.id, vaccine());
      const res = await http()
        .patch(`/v1/animals/${animal.id}/health/${entry.id}`)
        .set(owner.auth)
        .send({ nextDueAt: daysFromToday(-31) })
        .expect(422);
      expect(fieldsOf(res)).toContain('nextDueAt:afterDate');
      const blank = await http()
        .patch(`/v1/animals/${animal.id}/health/${entry.id}`)
        .set(owner.auth)
        .send({ title: null })
        .expect(422);
      expect(fieldsOf(blank)).toContain('title:required');
    });
  });

  describe('order and cursor', () => {
    it('lists by date DESC, createdAt DESC with a cursor, filters by repeated type, rejects bad cursors', async () => {
      const { owner, animal } = await ownerWithAnimal();
      // Created out of date order: the history follows the date of each event.
      const dates = [-5, -200, -1, -5, -90];
      const created: HealthEntry[] = [];
      for (const [i, d] of dates.entries()) {
        created.push(
          await addEntry(owner.auth, animal.id, {
            type: i % 2 ? 'VET_VISIT' : 'MEDICATION',
            date: daysFromToday(d),
            title: `Registo ${i}`,
          }),
        );
      }
      // Same day: the one written last first (never the random order of the uuids).
      const expected = created
        .map((e, i) => ({ e, i }))
        .sort((a, b) =>
          a.e.date === b.e.date ? b.i - a.i : b.e.date.localeCompare(a.e.date),
        )
        .map(({ e }) => e.id);
      expect((await list(owner.auth, animal.id)).map((e) => e.id)).toEqual(
        expected,
      );

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res: request.Response = await http()
          .get(`/v1/animals/${animal.id}/health`)
          .query({ limit: 2, ...(cursor ? { cursor } : {}) })
          .set(owner.auth)
          .expect(200);
        const page = healthEntryPageSchema.parse(res.body);
        seen.push(...page.items.map((e) => e.id));
        cursor = page.nextCursor;
      } while (cursor);
      expect(seen).toEqual(expected);

      const visits = await list(owner.auth, animal.id, '?type=VET_VISIT');
      expect(visits.map((e) => e.type)).toEqual(['VET_VISIT', 'VET_VISIT']);
      const both = await list(
        owner.auth,
        animal.id,
        '?type=VET_VISIT&type=MEDICATION',
      );
      expect(both).toHaveLength(5);
      await http()
        .get(`/v1/animals/${animal.id}/health?type=SURGERY`)
        .set(owner.auth)
        .expect(422);

      await http()
        .get(`/v1/animals/${animal.id}/health?cursor=bm9wZQ`)
        .set(owner.auth)
        .expect(400)
        .expect((r) => expect(r.body.code).toBe('INVALID_CURSOR'));
    });

    it('several weights on one day: the latest written is "Último peso", across pages too', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const day = daysFromToday(0);
      const kgs = [12.4, 12.6, 12.8, 13, 12.9, 13.1];
      for (const weightKg of kgs) {
        await addEntry(owner.auth, animal.id, {
          type: 'WEIGHT',
          date: day,
          weightKg,
        });
      }
      const latest = await list(owner.auth, animal.id, '?type=WEIGHT&limit=2');
      expect(latest.map((e) => e.weightKg)).toEqual([13.1, 12.9]);

      const seen: (number | null)[] = [];
      let cursor: string | null = null;
      do {
        const res: request.Response = await http()
          .get(`/v1/animals/${animal.id}/health`)
          .query({ limit: 1, ...(cursor ? { cursor } : {}) })
          .set(owner.auth)
          .expect(200);
        const page = healthEntryPageSchema.parse(res.body);
        seen.push(...page.items.map((e) => e.weightKg));
        cursor = page.nextCursor;
      } while (cursor);
      expect(seen).toEqual([...kgs].reverse());
    });
  });

  describe('pending (series)', () => {
    it('the latest entry of a series closes the previous one', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const rabies1 = await addEntry(
        owner.auth,
        animal.id,
        vaccine({
          date: daysFromToday(-400),
          nextDueAt: daysFromToday(-35),
        }),
      );
      const poly = await addEntry(
        owner.auth,
        animal.id,
        vaccine({
          title: 'Polivalente',
          date: daysFromToday(-100),
          nextDueAt: daysFromToday(265),
        }),
      );
      const dewormA = await addEntry(owner.auth, animal.id, {
        type: 'DEWORMING_INTERNAL',
        date: daysFromToday(-100),
        title: 'Milbemax',
        nextDueAt: daysFromToday(-10),
      });
      const external = await addEntry(owner.auth, animal.id, {
        type: 'DEWORMING_EXTERNAL',
        date: daysFromToday(-20),
        title: 'Pipeta',
        nextDueAt: daysFromToday(10),
      });
      let pending = await pendingOf(owner.auth, animal.id);
      expect(pending.get(rabies1.id)).toBe(true);

      // Same series despite case, accents and spacing.
      const rabies2 = await addEntry(
        owner.auth,
        animal.id,
        vaccine({
          title: '  RÁIVA ',
          date: daysFromToday(-35),
          nextDueAt: daysFromToday(330),
        }),
      );
      // A new internal deworming with another product closes the old one; external untouched.
      const dewormB = await addEntry(owner.auth, animal.id, {
        type: 'DEWORMING_INTERNAL',
        date: daysFromToday(-1),
        title: 'Drontal',
        nextDueAt: daysFromToday(90),
      });
      pending = await pendingOf(owner.auth, animal.id);
      expect(pending.get(rabies1.id)).toBe(false);
      expect(pending.get(rabies2.id)).toBe(true);
      expect(pending.get(poly.id)).toBe(true);
      expect(pending.get(dewormA.id)).toBe(false);
      expect(pending.get(dewormB.id)).toBe(true);
      expect(pending.get(external.id)).toBe(true);

      // Deleting the new one reopens the old one.
      await http()
        .delete(`/v1/animals/${animal.id}/health/${dewormB.id}`)
        .set(owner.auth)
        .expect(204);
      pending = await pendingOf(owner.auth, animal.id);
      expect(pending.get(dewormA.id)).toBe(true);

      // "Já não é preciso": no next date, out of upcoming.
      await http()
        .patch(`/v1/animals/${animal.id}/health/${poly.id}`)
        .set(owner.auth)
        .send({ nextDueAt: null })
        .expect(200)
        .expect((r) => expect(r.body.pending).toBe(false));
      const upcoming = await http()
        .get(`/v1/me/health/upcoming?animalId=${animal.id}`)
        .set(owner.auth)
        .expect(200);
      expect(
        upcomingHealthPageSchema.parse(upcoming.body).items.map((i) => i.id),
      ).toEqual([dewormA.id, external.id, rabies2.id]);
    });

    it('external deworming is one series per product: a pipette never closes the collar (#47)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const external = (title: string, date: number, nextDueAt: number) =>
        addEntry(owner.auth, animal.id, {
          type: 'DEWORMING_EXTERNAL',
          date: daysFromToday(date),
          title,
          nextDueAt: daysFromToday(nextDueAt),
        });
      const collar = await external('Coleira Scalibor', -30, 150);
      const pipette1 = await external('Pipeta', -20, 10);
      let pending = await pendingOf(owner.auth, animal.id);
      expect(pending.get(collar.id)).toBe(true);
      expect(pending.get(pipette1.id)).toBe(true);

      // The next pipette (same product despite case and spaces) closes only the first one.
      const pipette2 = await external(' PIPETA ', -1, 29);
      pending = await pendingOf(owner.auth, animal.id);
      expect(pending.get(collar.id)).toBe(true);
      expect(pending.get(pipette1.id)).toBe(false);
      expect(pending.get(pipette2.id)).toBe(true);
    });
  });

  describe('migration external_deworming_series (#47)', () => {
    it('recomputes the seriesKey of existing external dewormings as healthSeriesKey does', async () => {
      const { animal } = await ownerWithAnimal();
      const old = (
        type: 'DEWORMING_EXTERNAL' | 'DEWORMING_INTERNAL',
        title: string,
      ) =>
        prisma.healthEntry.create({
          data: {
            animalId: animal.id,
            type,
            date: new Date(`${lisbonTodayIso(new Date())}T00:00:00.000Z`),
            title,
            seriesKey: '',
          },
        });
      const titles = [
        'Coleira  Scalibor',
        '\tPIPETA ',
        'Pipeta Advantíx  Ção',
        'Anti-pulgas',
      ];
      const external = await Promise.all(
        titles.map((t) => old('DEWORMING_EXTERNAL', t)),
      );
      const internal = await old('DEWORMING_INTERNAL', 'Milbemax');

      const sql = readFileSync(
        new URL(
          '../prisma/migrations/20261118120000_external_deworming_series/migration.sql',
          import.meta.url,
        ),
        'utf8',
      );
      await prisma.$executeRawUnsafe(sql);

      const rows = await prisma.healthEntry.findMany({
        where: { animalId: animal.id },
        select: { id: true, type: true, title: true, seriesKey: true },
      });
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const e of external) {
        expect(byId.get(e.id)!.seriesKey).toBe(
          healthSeriesKey('DEWORMING_EXTERNAL', e.title),
        );
      }
      expect(byId.get(external[1]!.id)!.seriesKey).toBe('pipeta');
      expect(byId.get(external[2]!.id)!.seriesKey).toBe('pipeta advantix cao');
      expect(byId.get(internal.id)!.seriesKey).toBe('');
    });
  });

  describe('upcoming', () => {
    it('lists pending entries of all my animals by nextDueAt ASC, id ASC, with a cursor and an animal filter', async () => {
      const { owner, animal } = await ownerWithAnimal('Bolinhas');
      const photoId = await createReadyPhotoRow(app, owner.user.id);
      const mia = await createTestAnimal(app, owner.auth, {
        name: 'Mia',
        species: 'CAT',
        photoIds: [photoId],
      });
      const a = await addEntry(
        owner.auth,
        animal.id,
        vaccine({
          nextDueAt: daysFromToday(10),
        }),
      );
      const b = await addEntry(owner.auth, mia.id, {
        type: 'DEWORMING_EXTERNAL',
        date: daysFromToday(-20),
        title: 'Pipeta',
        nextDueAt: daysFromToday(-3),
      });
      const c = await addEntry(
        owner.auth,
        mia.id,
        vaccine({
          nextDueAt: daysFromToday(10),
        }),
      );
      // Not pending: no next date, a weight, a closed series.
      await addEntry(owner.auth, animal.id, {
        type: 'VET_VISIT',
        date: today(),
        title: 'Revisão',
      });
      await addEntry(owner.auth, animal.id, {
        type: 'WEIGHT',
        date: today(),
        weightKg: 8,
      });
      // Someone else's pending entry never shows up.
      const other = await ownerWithAnimal('Thor');
      await addEntry(
        other.owner.auth,
        other.animal.id,
        vaccine({
          nextDueAt: daysFromToday(1),
        }),
      );

      const res = await http()
        .get('/v1/me/health/upcoming')
        .set(owner.auth)
        .expect(200);
      const page = upcomingHealthPageSchema.parse(res.body);
      const sameDay = [a.id, c.id].sort();
      expect(page.items.map((i) => i.id)).toEqual([b.id, ...sameDay]);
      expect(page.items.every((i) => i.pending)).toBe(true);
      const miaItem = page.items.find((i) => i.id === b.id)!;
      expect(miaItem.animal).toMatchObject({
        id: mia.id,
        name: 'Mia',
        species: 'CAT',
      });
      expect(miaItem.animal.photo?.id).toBe(photoId);
      expect(page.items.find((i) => i.id === a.id)!.animal.photo).toBeNull();

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const r: request.Response = await http()
          .get('/v1/me/health/upcoming')
          .query({ limit: 1, ...(cursor ? { cursor } : {}) })
          .set(owner.auth)
          .expect(200);
        const p = upcomingHealthPageSchema.parse(r.body);
        seen.push(...p.items.map((i) => i.id));
        cursor = p.nextCursor;
      } while (cursor);
      expect(seen).toEqual([b.id, ...sameDay]);

      const onlyMia = await http()
        .get(`/v1/me/health/upcoming?animalId=${mia.id}`)
        .set(owner.auth)
        .expect(200);
      expect(onlyMia.body.items.map((i: HealthEntry) => i.id)).toEqual([
        b.id,
        c.id,
      ]);
      await http()
        .get('/v1/me/health/upcoming?cursor=bm9wZQ')
        .set(owner.auth)
        .expect(400);
    });
  });

  describe('foreign access', () => {
    it('answers 404 to anyone but the owner on every route, 401 anonymous', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const entry = await addEntry(owner.auth, animal.id, vaccine());
      const stranger = await registerUser(app);
      const base = `/v1/animals/${animal.id}/health`;
      const animalNotFound = (r: request.Response) =>
        expect(r.body.code).toBe('ANIMAL_NOT_FOUND');

      await http()
        .get(base)
        .set(stranger.auth)
        .expect(404)
        .expect(animalNotFound);
      await http()
        .post(base)
        .set(stranger.auth)
        .send(vaccine())
        .expect(404)
        .expect(animalNotFound);
      await http()
        .get(`${base}/${entry.id}`)
        .set(stranger.auth)
        .expect(404)
        .expect(animalNotFound);
      await http()
        .patch(`${base}/${entry.id}`)
        .set(stranger.auth)
        .send({ title: 'Hacked' })
        .expect(404);
      await http().delete(`${base}/${entry.id}`).set(stranger.auth).expect(404);
      await http()
        .get(`/v1/me/health/upcoming?animalId=${animal.id}`)
        .set(stranger.auth)
        .expect(404)
        .expect(animalNotFound);
      // The stranger's own upcoming list does not include it.
      const theirs = await http()
        .get('/v1/me/health/upcoming')
        .set(stranger.auth)
        .expect(200);
      expect(theirs.body.items).toEqual([]);
      // Untouched.
      const still = await http()
        .get(`${base}/${entry.id}`)
        .set(owner.auth)
        .expect(200);
      expect(still.body.title).toBe('Raiva');

      for (const [method, path] of [
        ['get', base],
        ['post', base],
        ['get', `${base}/${entry.id}`],
        ['patch', `${base}/${entry.id}`],
        ['delete', `${base}/${entry.id}`],
        ['get', '/v1/me/health/upcoming'],
      ] as const) {
        await http()[method](path).expect(401);
      }

      // Another animal of the same owner: the entry id does not belong to it.
      const second = await createTestAnimal(app, owner.auth, { name: 'Mia' });
      await http()
        .get(`/v1/animals/${second.id}/health/${entry.id}`)
        .set(owner.auth)
        .expect(404)
        .expect((r) => expect(r.body.code).toBe('HEALTH_ENTRY_NOT_FOUND'));
      await http()
        .delete(`/v1/animals/${second.id}/health/${entry.id}`)
        .set(owner.auth)
        .expect(404);
      // Malformed ids.
      await http()
        .get('/v1/animals/not-a-uuid/health')
        .set(owner.auth)
        .expect(404)
        .expect(animalNotFound);
      await http()
        .get(`${base}/not-a-uuid`)
        .set(owner.auth)
        .expect(404)
        .expect((r) => expect(r.body.code).toBe('HEALTH_ENTRY_NOT_FOUND'));
      await http()
        .get('/v1/me/health/upcoming?animalId=nope')
        .set(owner.auth)
        .expect(404);
    });
  });

  describe('limits', () => {
    it('rejects the 501st entry with 422 HEALTH_ENTRY_LIMIT', async () => {
      const { owner, animal } = await ownerWithAnimal();
      await prisma.healthEntry.createMany({
        data: Array.from({ length: 500 }, (_, i) => ({
          animalId: animal.id,
          type: 'VET_VISIT' as const,
          date: new Date(`${daysFromToday(-(i % 300))}T00:00:00.000Z`),
          title: `Consulta ${i}`,
          seriesKey: `consulta ${i}`,
        })),
      });
      const res = await http()
        .post(`/v1/animals/${animal.id}/health`)
        .set(owner.auth)
        .send(vaccine())
        .expect(422);
      expect(res.body.code).toBe('HEALTH_ENTRY_LIMIT');
    });
  });

  describe('reminders with PUSH_ENABLED=false', () => {
    it('stores the inbox row without calling Expo (pushedAt null)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      await http()
        .post('/v1/me/devices')
        .set(owner.auth)
        .send({
          expoPushToken: `ExponentPushToken[off-${owner.user.id.slice(0, 8)}]`,
          platform: 'android',
        })
        .expect(201);
      const day = addDaysIso(today(), 400 + Math.floor(Math.random() * 2800));
      await addEntry(
        owner.auth,
        animal.id,
        vaccine({ date: today(), nextDueAt: day }),
      );
      const result = await app.get(HealthRemindersService).runForDay(day);
      expect(result.notifications).toBeGreaterThanOrEqual(1);
      const rows = await prisma.notification.findMany({
        where: { userId: owner.user.id, type: 'HEALTH_REMINDER' },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.pushedAt).toBeNull();
      expect(rows[0]!.payload).toMatchObject({
        animalId: animal.id,
        moreCount: 0,
      });
    });
  });

  describe('cascades', () => {
    it('deleting the animal removes its entries, reminder logs and HEALTH_REMINDER inbox rows only', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const keep = await createTestAnimal(app, owner.auth, { name: 'Mia' });
      await addEntry(owner.auth, animal.id, vaccine());
      const kept = await addEntry(owner.auth, keep.id, vaccine());
      for (const a of [animal, keep]) {
        const n = await prisma.notification.create({
          data: {
            userId: owner.user.id,
            type: 'HEALTH_REMINDER',
            payload: {
              animalId: a.id,
              animalName: a.name,
              items: [],
              moreCount: 0,
            },
          },
        });
        await prisma.healthReminderLog.create({
          data: {
            animalId: a.id,
            day: new Date(`${today()}T00:00:00.000Z`),
            notificationId: n.id,
          },
        });
      }
      const otherType = await prisma.notification.create({
        data: {
          userId: owner.user.id,
          type: 'QR_SCAN',
          payload: { animalId: animal.id, animalName: animal.name },
        },
      });

      await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(204);
      expect(
        await prisma.healthEntry.count({ where: { animalId: animal.id } }),
      ).toBe(0);
      expect(
        await prisma.healthReminderLog.count({
          where: { animalId: animal.id },
        }),
      ).toBe(0);
      const inbox = await prisma.notification.findMany({
        where: { userId: owner.user.id },
        select: { id: true, type: true, payload: true },
      });
      expect(
        inbox.filter(
          (n) =>
            n.type === 'HEALTH_REMINDER' &&
            (n.payload as { animalId: string }).animalId === animal.id,
        ),
      ).toEqual([]);
      expect(inbox.map((n) => n.id)).toContain(otherType.id);
      expect(
        inbox.some(
          (n) =>
            n.type === 'HEALTH_REMINDER' &&
            (n.payload as { animalId: string }).animalId === keep.id,
        ),
      ).toBe(true);
      expect(
        await prisma.healthEntry.findUnique({ where: { id: kept.id } }),
      ).not.toBeNull();
      expect(
        await prisma.healthReminderLog.count({ where: { animalId: keep.id } }),
      ).toBe(1);
    });

    it('deleting the account removes everything', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const entry = await addEntry(owner.auth, animal.id, vaccine());
      await prisma.healthReminderLog.create({
        data: {
          animalId: animal.id,
          day: new Date(`${today()}T00:00:00.000Z`),
        },
      });
      await http()
        .delete('/v1/me')
        .set(owner.auth)
        .send({ password: owner.password })
        .expect(204);
      expect(
        await prisma.healthEntry.findUnique({ where: { id: entry.id } }),
      ).toBeNull();
      expect(
        await prisma.healthReminderLog.count({
          where: { animalId: animal.id },
        }),
      ).toBe(0);
    });

    it('ignores an unknown entry id (404) without leaking', async () => {
      const { owner, animal } = await ownerWithAnimal();
      await http()
        .patch(`/v1/animals/${animal.id}/health/${randomUUID()}`)
        .set(owner.auth)
        .send({ notes: 'x' })
        .expect(404)
        .expect((r) => expect(r.body.code).toBe('HEALTH_ENTRY_NOT_FOUND'));
    });
  });
});
