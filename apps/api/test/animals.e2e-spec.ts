import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  ANIMAL_ERROR_CODES,
  type Breed,
  breedSchema,
  COMMON_ERROR_CODES,
  MEDIA_ERROR_CODES,
  ownerAnimalSchema,
  publicAnimalSchema,
} from '@patudos/shared';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import { createTestAlert, registerUser, type TestUser } from './helpers.js';

const MICROCHIP = '620098100123456';
const MIXED = 'Sem raça definida';

describe('animals (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let dogBreed: Breed;
  let catBreed: Breed;
  const http = () => request(app.getHttpServer());

  /** A processed photo as the media pipeline would leave it. */
  async function createReadyPhoto(ownerId: string): Promise<string> {
    const key = `photos/${randomUUID()}`;
    const photo = await prisma.photo.create({
      data: {
        ownerId,
        status: 'READY',
        contentType: 'image/jpeg',
        width: 2048,
        height: 1536,
        variants: {
          thumb: { key: `${key}/thumb.webp`, width: 320, height: 240 },
          medium: { key: `${key}/medium.webp`, width: 1080, height: 810 },
          large: { key: `${key}/large.webp`, width: 2048, height: 1536 },
        },
      },
    });
    return photo.id;
  }

  function fullBody(photoIds: string[] = []) {
    return {
      name: 'Bolinhas',
      species: 'DOG',
      breedId: dogBreed.id,
      sex: 'MALE',
      birthDate: '2021-05-01',
      birthPrecision: 'MONTH',
      size: 'MEDIUM',
      colors: ['BLACK', 'WHITE'],
      distinctiveMarks: 'Mancha branca no peito',
      neutered: true,
      microchip: MICROCHIP,
      photoIds,
    };
  }

  async function createAnimal(
    owner: TestUser,
    body: Record<string, unknown> = fullBody(),
  ) {
    const res = await http()
      .post('/v1/animals')
      .set(owner.auth)
      .send(body)
      .expect(201);
    return ownerAnimalSchema.parse(res.body);
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    const dogs = await http().get('/v1/breeds?species=DOG').expect(200);
    const cats = await http().get('/v1/breeds?species=CAT').expect(200);
    dogBreed = breedSchema.parse(
      dogs.body.find((b: Breed) => b.namePt === 'Labrador Retriever'),
    );
    catBreed = breedSchema.parse(
      cats.body.find((b: Breed) => b.namePt === 'Siamês'),
    );
  });
  afterAll(async () => {
    await app.close();
  });

  describe('GET /breeds', () => {
    it('is public, lists mixed breed first and then alphabetically', async () => {
      const res = await http().get('/v1/breeds?species=DOG').expect(200);
      const breeds = res.body.map((b: unknown) => breedSchema.parse(b));
      expect(breeds.length).toBeGreaterThan(50);
      expect(breeds[0].namePt).toBe(MIXED);
      expect(breeds.every((b: Breed) => b.species === 'DOG')).toBe(true);
      const names = breeds.slice(1).map((b: Breed) => b.namePt);
      const sorted = [...names].sort(new Intl.Collator('pt').compare);
      expect(names).toEqual(sorted);
      expect(names).toContain('Cão de Água Português');
    });

    it('filters by species and returns everything when omitted', async () => {
      const cats = await http().get('/v1/breeds?species=CAT').expect(200);
      expect(cats.body.length).toBeGreaterThan(25);
      expect(cats.body.every((b: Breed) => b.species === 'CAT')).toBe(true);
      expect(cats.body[0].namePt).toBe(MIXED);

      const other = await http().get('/v1/breeds?species=OTHER').expect(200);
      expect(other.body).toHaveLength(1);
      expect(other.body[0].namePt).toBe(MIXED);

      const all = await http().get('/v1/breeds').expect(200);
      expect(all.body.length).toBe(
        cats.body.length +
          other.body.length +
          (await http().get('/v1/breeds?species=DOG')).body.length,
      );
    });

    it('rejects an unknown species with 422', async () => {
      const res = await http().get('/v1/breeds?species=BIRD').expect(422);
      expect(res.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
    });
  });

  describe('POST /animals', () => {
    it('creates an animal with photos in the given order and returns the owner view', async () => {
      const owner = await registerUser(app);
      const p1 = await createReadyPhoto(owner.user.id);
      const p2 = await createReadyPhoto(owner.user.id);
      const p3 = await createReadyPhoto(owner.user.id);
      const ordered = [p3, p1, p2];
      const res = await http()
        .post('/v1/animals')
        .set(owner.auth)
        .send(fullBody(ordered))
        .expect(201);
      const animal = ownerAnimalSchema.parse(res.body);

      expect(animal).toMatchObject({
        name: 'Bolinhas',
        species: 'DOG',
        breed: dogBreed,
        sex: 'MALE',
        birthDate: '2021-05-01',
        birthPrecision: 'MONTH',
        size: 'MEDIUM',
        colors: ['BLACK', 'WHITE'],
        distinctiveMarks: 'Mancha branca no peito',
        neutered: true,
        microchip: MICROCHIP,
        followersCount: 0,
        postsCount: 0,
      });
      expect(animal.owner.id).toBe(owner.user.id);
      expect(animal.publicSlug).toMatch(/^bolinhas-[a-z0-9]{6}$/);
      expect(animal.qrToken).toMatch(/^[a-z2-7]{20}$/);
      expect(animal.photos.map((p) => p.id)).toEqual(ordered);
      expect(animal.photos[0]?.thumb.url).toContain('thumb.webp');
    });

    it('accepts the minimal body and defaults the optional fields to null', async () => {
      const owner = await registerUser(app);
      const animal = await createAnimal(owner, {
        name: '  Tareco  ',
        species: 'CAT',
        sex: 'UNKNOWN',
        size: 'SMALL',
        colors: ['ORANGE'],
      });
      expect(animal).toMatchObject({
        name: 'Tareco',
        breed: null,
        birthDate: null,
        birthPrecision: null,
        distinctiveMarks: null,
        neutered: null,
        microchip: null,
        photos: [],
      });
    });

    it('rejects an unknown breed (404) and a breed of another species (422)', async () => {
      const owner = await registerUser(app);
      const unknown = await http()
        .post('/v1/animals')
        .set(owner.auth)
        .send({ ...fullBody(), breedId: 999_999 })
        .expect(404);
      expect(unknown.body.code).toBe(ANIMAL_ERROR_CODES.BREED_NOT_FOUND);

      const mismatch = await http()
        .post('/v1/animals')
        .set(owner.auth)
        .send({ ...fullBody(), breedId: catBreed.id })
        .expect(422);
      expect(mismatch.body.code).toBe(
        ANIMAL_ERROR_CODES.BREED_SPECIES_MISMATCH,
      );
    });

    it("rejects another user's photo, a pending photo and more than 10 photos", async () => {
      const owner = await registerUser(app);
      const other = await registerUser(app);
      const foreign = await createReadyPhoto(other.user.id);
      const stolen = await http()
        .post('/v1/animals')
        .set(owner.auth)
        .send(fullBody([foreign]))
        .expect(404);
      expect(stolen.body.code).toBe(MEDIA_ERROR_CODES.PHOTO_NOT_FOUND);

      const pending = await prisma.photo.create({
        data: { ownerId: owner.user.id, contentType: 'image/jpeg' },
      });
      const notReady = await http()
        .post('/v1/animals')
        .set(owner.auth)
        .send(fullBody([pending.id]))
        .expect(404);
      expect(notReady.body.code).toBe(MEDIA_ERROR_CODES.PHOTO_NOT_FOUND);

      const eleven: string[] = [];
      for (let i = 0; i < 11; i++)
        eleven.push(await createReadyPhoto(owner.user.id));
      const tooMany = await http()
        .post('/v1/animals')
        .set(owner.auth)
        .send(fullBody(eleven))
        .expect(422);
      expect(tooMany.body.code).toBe(ANIMAL_ERROR_CODES.TOO_MANY_PHOTOS);
    });

    it('validates the body field by field', async () => {
      const owner = await registerUser(app);
      const cases: [string, Record<string, unknown>][] = [
        ['colors', { colors: [] }],
        ['colors', { colors: ['PINK'] }],
        ['microchip', { microchip: '12345' }],
        ['microchip', { microchip: 'abcdefghijklmno' }],
        ['birthDate', { birthDate: '01/05/2021' }],
        ['birthDate', { birthDate: '2021-02-30' }],
        ['birthPrecision', { birthPrecision: 'WEEK' }],
        ['name', { name: '' }],
        ['name', { name: 'x'.repeat(41) }],
        ['species', { species: 'BIRD' }],
        ['photoIds', { photoIds: ['not-a-uuid'] }],
        ['breedId', { breedId: 'abc' }],
      ];
      for (const [field, patch] of cases) {
        const res = await http()
          .post('/v1/animals')
          .set(owner.auth)
          .send({ ...fullBody(), ...patch })
          .expect(422);
        expect(res.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
        expect(
          res.body.details.map((d: { field: string }) => d.field),
        ).toContain(field);
      }
    });

    it('requires authentication', async () => {
      await http().post('/v1/animals').send(fullBody()).expect(401);
    });
  });

  describe('GET /animals/:id — privacy', () => {
    it('returns the owner view only to the owner and never leaks microchip or qrToken', async () => {
      const owner = await registerUser(app);
      const stranger = await registerUser(app);
      const photoId = await createReadyPhoto(owner.user.id);
      const created = await createAnimal(owner, fullBody([photoId]));

      const mine = await http()
        .get(`/v1/animals/${created.id}`)
        .set(owner.auth)
        .expect(200);
      const ownerView = ownerAnimalSchema.parse(mine.body);
      expect(ownerView.microchip).toBe(MICROCHIP);
      expect(ownerView.qrToken).toBe(created.qrToken);

      for (const res of [
        await http()
          .get(`/v1/animals/${created.id}`)
          .set(stranger.auth)
          .expect(200),
        await http().get(`/v1/animals/${created.id}`).expect(200),
      ]) {
        const pub = publicAnimalSchema.parse(res.body);
        expect(pub.id).toBe(created.id);
        expect(pub.photos.map((p) => p.id)).toEqual([photoId]);
        expect('microchip' in res.body).toBe(false);
        expect('qrToken' in res.body).toBe(false);
        expect(JSON.stringify(res.body)).not.toContain(MICROCHIP);
        expect(JSON.stringify(res.body)).not.toContain(created.qrToken);
        // The owner embed is the public user shape only.
        expect('email' in res.body.owner).toBe(false);
      }
    });

    it('returns 404 ANIMAL_NOT_FOUND for unknown and malformed ids', async () => {
      const missing = await http()
        .get(`/v1/animals/${randomUUID()}`)
        .expect(404);
      expect(missing.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);
      const malformed = await http().get('/v1/animals/not-a-uuid').expect(404);
      expect(malformed.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);
    });
  });

  describe('PATCH / PUT photos / DELETE — authorization', () => {
    it("another user cannot modify or delete someone else's animal (404, no existence leak)", async () => {
      const owner = await registerUser(app);
      const stranger = await registerUser(app);
      const animal = await createAnimal(owner);
      const strangerPhoto = await createReadyPhoto(stranger.user.id);

      const patch = await http()
        .patch(`/v1/animals/${animal.id}`)
        .set(stranger.auth)
        .send({ name: 'Hacked' })
        .expect(404);
      expect(patch.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);

      const put = await http()
        .put(`/v1/animals/${animal.id}/photos`)
        .set(stranger.auth)
        .send({ photoIds: [strangerPhoto] })
        .expect(404);
      expect(put.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);

      const del = await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(stranger.auth)
        .expect(404);
      expect(del.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);

      // Unauthenticated writes are 401.
      await http()
        .patch(`/v1/animals/${animal.id}`)
        .send({ name: 'x' })
        .expect(401);
      await http().delete(`/v1/animals/${animal.id}`).expect(401);

      // Nothing changed.
      const still = await http()
        .get(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(200);
      expect(still.body.name).toBe('Bolinhas');
      expect(still.body.photos).toEqual([]);
    });

    it('the owner can rename, clear the breed with null and change species', async () => {
      const owner = await registerUser(app);
      const animal = await createAnimal(owner);

      const res = await http()
        .patch(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .send({ name: 'Bolas', breedId: null, neutered: null, birthDate: null })
        .expect(200);
      const updated = ownerAnimalSchema.parse(res.body);
      expect(updated).toMatchObject({
        name: 'Bolas',
        breed: null,
        neutered: null,
        birthDate: null,
        microchip: MICROCHIP,
        publicSlug: animal.publicSlug,
        qrToken: animal.qrToken,
      });

      // Changing species while keeping a breed of the old species is a mismatch.
      const back = await createAnimal(owner);
      const mismatch = await http()
        .patch(`/v1/animals/${back.id}`)
        .set(owner.auth)
        .send({ species: 'CAT' })
        .expect(422);
      expect(mismatch.body.code).toBe(
        ANIMAL_ERROR_CODES.BREED_SPECIES_MISMATCH,
      );
      const ok = await http()
        .patch(`/v1/animals/${back.id}`)
        .set(owner.auth)
        .send({ species: 'CAT', breedId: catBreed.id })
        .expect(200);
      expect(ok.body.breed).toEqual(catBreed);

      // Partial updates are validated like creates.
      const bad = await http()
        .patch(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .send({ microchip: '123' })
        .expect(422);
      expect(bad.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
      await http()
        .patch(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .send({ name: null })
        .expect(422);
    });

    it('PATCH with photoIds and PUT /photos replace the set and the order', async () => {
      const owner = await registerUser(app);
      const stranger = await registerUser(app);
      const [a, b, c] = [
        await createReadyPhoto(owner.user.id),
        await createReadyPhoto(owner.user.id),
        await createReadyPhoto(owner.user.id),
      ];
      const animal = await createAnimal(owner, fullBody([a, b]));

      const put = await http()
        .put(`/v1/animals/${animal.id}/photos`)
        .set(owner.auth)
        .send({ photoIds: [c, a] })
        .expect(200);
      expect(ownerAnimalSchema.parse(put.body).photos.map((p) => p.id)).toEqual(
        [c, a],
      );

      const patch = await http()
        .patch(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .send({ photoIds: [a] })
        .expect(200);
      expect(patch.body.photos.map((p: { id: string }) => p.id)).toEqual([a]);

      // A PATCH without photoIds leaves the photos alone.
      const rename = await http()
        .patch(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .send({ name: 'Ainda com fotos' })
        .expect(200);
      expect(rename.body.photos.map((p: { id: string }) => p.id)).toEqual([a]);

      const foreign = await createReadyPhoto(stranger.user.id);
      const bad = await http()
        .put(`/v1/animals/${animal.id}/photos`)
        .set(owner.auth)
        .send({ photoIds: [a, foreign] })
        .expect(404);
      expect(bad.body.code).toBe(MEDIA_ERROR_CODES.PHOTO_NOT_FOUND);

      const cleared = await http()
        .put(`/v1/animals/${animal.id}/photos`)
        .set(owner.auth)
        .send({ photoIds: [] })
        .expect(200);
      expect(cleared.body.photos).toEqual([]);
    });

    it('the owner can delete; the animal is then gone for everyone', async () => {
      const owner = await registerUser(app);
      const animal = await createAnimal(owner);
      await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(204);
      const gone = await http()
        .get(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(404);
      expect(gone.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);
      await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(404);
    });
  });

  describe('GET /animals/:id — activeAlert', () => {
    it('everyone sees the ACTIVE alert (id, slug, lastSeenAt) but never its location', async () => {
      const owner = await registerUser(app);
      const stranger = await registerUser(app);
      const animal = await createAnimal(owner);
      const before = publicAnimalSchema.parse(
        (await http().get(`/v1/animals/${animal.id}`).expect(200)).body,
      );
      expect(before.activeAlert).toBeNull();

      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenLocation: { lat: 41.1234567, lng: -8.6543219 },
      });
      const expected = {
        id: alert.id,
        publicSlug: alert.publicSlug,
        lastSeenAt: alert.lastSeenAt,
      };
      for (const auth of [owner.auth, stranger.auth, undefined]) {
        const req = http().get(`/v1/animals/${animal.id}`);
        const res = await (auth ? req.set(auth) : req).expect(200);
        expect(res.body.activeAlert).toEqual(expected);
        const json = JSON.stringify(res.body);
        expect(json).not.toContain('41.123');
        expect(json).not.toContain('8.654');
        expect(json).not.toContain('lastSeenLocation');
      }
      const mine = await http()
        .get('/v1/me/animals')
        .set(owner.auth)
        .expect(200);
      expect(mine.body[0].activeAlert).toEqual(expected);

      await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({})
        .expect(200);
      const after = await http()
        .get(`/v1/animals/${animal.id}`)
        .set(stranger.auth)
        .expect(200);
      expect(after.body.activeAlert).toBeNull();
    });

    it('is null for a viewer blocked either way with the owner (the alert is hidden from them)', async () => {
      const owner = await registerUser(app);
      const blocker = await registerUser(app);
      const blocked = await registerUser(app);
      const stranger = await registerUser(app);
      const animal = await createAnimal(owner);
      const alert = await createTestAlert(app, owner.auth, animal.id);
      await http()
        .post(`/v1/users/${owner.user.id}/block`)
        .set(blocker.auth)
        .expect(204);
      await http()
        .post(`/v1/users/${blocked.user.id}/block`)
        .set(owner.auth)
        .expect(204);

      for (const viewer of [blocker, blocked]) {
        const res = await http()
          .get(`/v1/animals/${animal.id}`)
          .set(viewer.auth)
          .expect(200);
        expect(res.body.activeAlert).toBeNull();
        await http().get(`/v1/alerts/${alert.id}`).set(viewer.auth).expect(404);
      }
      const seen = await http()
        .get(`/v1/animals/${animal.id}`)
        .set(stranger.auth)
        .expect(200);
      expect(seen.body.activeAlert).toMatchObject({ id: alert.id });
    });
  });

  describe('DELETE with an ACTIVE alert', () => {
    it('422 ANIMAL_HAS_ACTIVE_ALERT until the alert is resolved', async () => {
      const owner = await registerUser(app);
      const animal = await createAnimal(owner);
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const res = await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(422);
      expect(res.body).toMatchObject({
        code: 'ANIMAL_HAS_ACTIVE_ALERT',
        details: { alertId: alert.id },
      });
      expect(await prisma.lostAlert.count({ where: { id: alert.id } })).toBe(1);

      await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect(200);
      await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(204);
    });
  });

  describe('GET /me/animals', () => {
    it("lists only the caller's animals, newest first, as owner views", async () => {
      const owner = await registerUser(app);
      const other = await registerUser(app);
      await createAnimal(other, { ...fullBody(), name: 'Alheio' });
      const first = await createAnimal(owner, { ...fullBody(), name: 'Um' });
      const second = await createAnimal(owner, { ...fullBody(), name: 'Dois' });

      const res = await http()
        .get('/v1/me/animals')
        .set(owner.auth)
        .expect(200);
      const list = res.body.map((a: unknown) => ownerAnimalSchema.parse(a));
      expect(list.map((a: { id: string }) => a.id)).toEqual([
        second.id,
        first.id,
      ]);
      expect(list[0].microchip).toBe(MICROCHIP);

      const newcomer = await registerUser(app);
      const empty = await http()
        .get('/v1/me/animals')
        .set(newcomer.auth)
        .expect(200);
      expect(empty.body).toEqual([]);
      await http().get('/v1/me/animals').expect(401);
    });
  });
});
