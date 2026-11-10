import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PhotoCleanupService } from '../src/media/photo-cleanup.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { StorageService } from '../src/storage/storage.service.js';
import { createTestApp } from './create-app.js';
import {
  createReadyPhotoRow,
  createTestAlert,
  createTestAnimal,
  createTestOrganization,
  createTestPost,
  createTestSighting,
  makeAdmin,
  registerUser,
  testJpeg,
  type TestUser,
  uploadTestPhoto,
} from './helpers.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('photo cleanup (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let storage: StorageService;
  let cleanup: PhotoCleanupService;
  let owner: TestUser;
  const http = () => request(app.getHttpServer());

  // A "now" far in the past: only rows this suite back-dates are ever older than the sweep's
  // cutoff, so the counts are exact even with the other suites' fresh photos in the database.
  const now = new Date('2001-03-10T04:00:00Z');
  const daysBefore = (days: number) => new Date(now.getTime() - days * DAY_MS);

  const backdate = (id: string, days: number) =>
    prisma.photo.update({
      where: { id },
      data: { createdAt: daysBefore(days) },
    });
  const rowExists = async (id: string) =>
    (await prisma.photo.findUnique({ where: { id } })) !== null;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    storage = app.get(StorageService);
    cleanup = app.get(PhotoCleanupService);
    owner = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('deleteIfUnreferenced', () => {
    it('deletes an unlinked photo: the row and its public objects', async () => {
      const photo = await uploadTestPhoto(app, owner.auth);
      expect((await fetch(photo.large.url)).status).toBe(200);

      await expect(cleanup.deleteIfUnreferenced([photo.id])).resolves.toBe(1);

      expect(await rowExists(photo.id)).toBe(false);
      expect((await fetch(photo.large.url)).status).toBe(404);
    });

    it('keeps a photo that is still linked (an avatar) and returns 0', async () => {
      const photo = await uploadTestPhoto(app, owner.auth);
      await prisma.user.update({
        where: { id: owner.user.id },
        data: { avatarPhotoId: photo.id },
      });

      await expect(cleanup.deleteIfUnreferenced([photo.id])).resolves.toBe(0);

      expect(await rowExists(photo.id)).toBe(true);
      expect((await fetch(photo.large.url)).status).toBe(200);
      await prisma.user.update({
        where: { id: owner.user.id },
        data: { avatarPhotoId: null },
      });
    });

    it('takes repeated and unknown ids without throwing (deleted once)', async () => {
      const id = await createReadyPhotoRow(app, owner.user.id);

      await expect(
        cleanup.deleteIfUnreferenced([id, id, randomUUID()]),
      ).resolves.toBe(1);
      await expect(cleanup.deleteIfUnreferenced([])).resolves.toBe(0);

      expect(await rowExists(id)).toBe(false);
    });

    it('does not throw when the storage fails (the row is still deleted)', async () => {
      const id = await createReadyPhotoRow(app, owner.user.id);
      const spy = vi
        .spyOn(storage, 'deleteObjects')
        .mockRejectedValueOnce(new Error('storage down'));

      await expect(cleanup.deleteIfUnreferenced([id])).resolves.toBe(1);

      expect(spy).toHaveBeenCalledWith('public', expect.any(Array));
      expect(await rowExists(id)).toBe(false);
    });
  });

  describe('sweep', () => {
    // Rows left behind by an interrupted earlier run (E2E_KEEP_DB) would skew the counts.
    beforeEach(async () => {
      await cleanup.sweep(now);
    });

    it('deletes unlinked photos older than 7 days, of any status, with their objects', async () => {
      const old = await uploadTestPhoto(app, owner.auth);
      await backdate(old.id, 8);
      const recent = await createReadyPhotoRow(app, owner.user.id);
      await backdate(recent, 6);
      const avatar = await createReadyPhotoRow(app, owner.user.id);
      await backdate(avatar, 30);
      await prisma.user.update({
        where: { id: owner.user.id },
        data: { avatarPhotoId: avatar },
      });

      // A PENDING upload whose original reached the private bucket but was never completed.
      const jpeg = await testJpeg();
      const created = await http()
        .post('/v1/uploads')
        .set(owner.auth)
        .send({ contentType: 'image/jpeg', sizeBytes: jpeg.length })
        .expect(201);
      const put = await fetch(created.body.uploadUrl, {
        method: 'PUT',
        headers: created.body.headers,
        body: new Uint8Array(jpeg),
      });
      expect(put.ok).toBe(true);
      const pendingId = created.body.photoId as string;
      const pending = await prisma.photo.findUniqueOrThrow({
        where: { id: pendingId },
      });
      expect(pending.status).toBe('PENDING');
      const incomingKey = pending.incomingKey!;
      expect(await storage.objectSize('incoming', incomingKey)).not.toBeNull();
      await backdate(pendingId, 8);

      await expect(cleanup.sweep(now)).resolves.toEqual({
        photos: 2,
        objects: 4,
        storageFailures: 0,
      });

      expect(await rowExists(old.id)).toBe(false);
      expect((await fetch(old.large.url)).status).toBe(404);
      expect(await rowExists(pendingId)).toBe(false);
      expect(await storage.objectSize('incoming', incomingKey)).toBeNull();
      expect(await rowExists(recent)).toBe(true);
      expect(await rowExists(avatar)).toBe(true);

      await prisma.user.update({
        where: { id: owner.user.id },
        data: { avatarPhotoId: null },
      });
      await prisma.photo.deleteMany({
        where: { id: { in: [recent, avatar] } },
      });
    });

    it('counts a storage failure and still deletes the row', async () => {
      const id = await createReadyPhotoRow(app, owner.user.id);
      await backdate(id, 8);
      const spy = vi
        .spyOn(storage, 'deleteObjects')
        .mockRejectedValueOnce(new Error('storage down'));

      const result = await cleanup.sweep(now);

      expect(spy).toHaveBeenCalledWith('public', expect.any(Array));
      expect(result.photos).toBe(1);
      expect(result.storageFailures).toBe(1);
      expect(await rowExists(id)).toBe(false);
    });

    it('empties more orphans than one batch', async () => {
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const id = await createReadyPhotoRow(app, owner.user.id);
        await backdate(id, 8);
        ids.push(id);
      }

      const result = await cleanup.sweep(now, 2);

      expect(result.photos).toBe(5);
      expect(await prisma.photo.count({ where: { id: { in: ids } } })).toBe(0);
    });
  });

  describe('posts', () => {
    it('deleting a post deletes its photos', async () => {
      const animal = await createTestAnimal(app, owner.auth);
      const a = await uploadTestPhoto(app, owner.auth);
      const b = await uploadTestPhoto(app, owner.auth);
      const post = await createTestPost(app, owner.auth, {
        animalIds: [animal.id],
        photoIds: [a.id, b.id],
        caption: 'Passeio',
      });

      await http().delete(`/v1/posts/${post.id}`).set(owner.auth).expect(204);

      expect(await rowExists(a.id)).toBe(false);
      expect(await rowExists(b.id)).toBe(false);
      expect((await fetch(a.large.url)).status).not.toBe(200);
      expect((await fetch(b.large.url)).status).not.toBe(200);
    });

    it('deleting a reunion post keeps the alert and animal photos', async () => {
      const photo = await uploadTestPhoto(app, owner.auth);
      const animal = await createTestAnimal(app, owner.auth);
      await http()
        .put(`/v1/animals/${animal.id}/photos`)
        .set(owner.auth)
        .send({ photoIds: [photo.id] })
        .expect(200);
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const found = await http()
        .post(`/v1/alerts/${alert.id}/found`)
        .set(owner.auth)
        .send({ createPost: true })
        .expect(200);
      const reunion = { id: found.body.reunionPostId as string };
      expect(reunion.id).toBeTruthy();

      await http()
        .delete(`/v1/posts/${reunion.id}`)
        .set(owner.auth)
        .expect(204);

      expect(await rowExists(photo.id)).toBe(true);
      expect((await fetch(photo.large.url)).status).toBe(200);
      expect(
        await prisma.alertPhoto.count({ where: { photoId: photo.id } }),
      ).toBe(1);
    });

    it('storage failure does not change the response', async () => {
      const animal = await createTestAnimal(app, owner.auth);
      const a = await uploadTestPhoto(app, owner.auth);
      const post = await createTestPost(app, owner.auth, {
        animalIds: [animal.id],
        photoIds: [a.id],
        caption: 'x',
      });
      const spy = vi
        .spyOn(storage, 'deleteObjects')
        .mockRejectedValueOnce(new Error('storage down'));

      await http().delete(`/v1/posts/${post.id}`).set(owner.auth).expect(204);

      expect(spy).toHaveBeenCalledWith('public', expect.any(Array));
      expect(await rowExists(a.id)).toBe(false);
    });
  });

  describe('animals', () => {
    const setPhotos = (animalId: string, photoIds: string[]) =>
      http()
        .put(`/v1/animals/${animalId}/photos`)
        .set(owner.auth)
        .send({ photoIds })
        .expect(200);

    it("deleting an animal deletes its photos, its alerts' photos and their sightings' photos", async () => {
      const finder = await registerUser(app);
      const a = await uploadTestPhoto(app, owner.auth);
      const s = await uploadTestPhoto(app, finder.auth);
      const animal = await createTestAnimal(app, owner.auth);
      await setPhotos(animal.id, [a.id]);
      const alert = await createTestAlert(app, owner.auth, animal.id);
      await createTestSighting(app, finder.auth, alert.id, { photoId: s.id });
      await http()
        .post(`/v1/alerts/${alert.id}/cancel`)
        .set(owner.auth)
        .expect(200);

      await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(204);

      expect(await rowExists(a.id)).toBe(false);
      expect(await rowExists(s.id)).toBe(false);
      expect((await fetch(a.large.url)).status).not.toBe(200);
      expect((await fetch(s.large.url)).status).not.toBe(200);
    });

    it('a photo of the deleted animal that is also in a post survives', async () => {
      const a = await uploadTestPhoto(app, owner.auth);
      const animal = await createTestAnimal(app, owner.auth);
      await setPhotos(animal.id, [a.id]);
      const post = await createTestPost(app, owner.auth, {
        animalIds: [animal.id],
        photoIds: [a.id],
        caption: 'Foto partilhada',
      });

      await http()
        .delete(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(204);

      expect(await rowExists(a.id)).toBe(true);
      expect((await fetch(a.large.url)).status).toBe(200);
      expect(
        await prisma.post.findUnique({ where: { id: post.id } }),
      ).not.toBeNull();
    });

    it('editing the animal without a photo deletes that photo', async () => {
      const a = await uploadTestPhoto(app, owner.auth);
      const b = await uploadTestPhoto(app, owner.auth);
      const animal = await createTestAnimal(app, owner.auth);
      await setPhotos(animal.id, [a.id, b.id]);

      await setPhotos(animal.id, [b.id]);

      expect(await rowExists(a.id)).toBe(false);
      expect(await rowExists(b.id)).toBe(true);
      expect((await fetch(a.large.url)).status).not.toBe(200);
    });

    it('a photo removed from the animal but used by its alert survives', async () => {
      const a = await uploadTestPhoto(app, owner.auth);
      const animal = await createTestAnimal(app, owner.auth);
      await setPhotos(animal.id, [a.id]);
      await createTestAlert(app, owner.auth, animal.id);

      await setPhotos(animal.id, []);

      expect(await rowExists(a.id)).toBe(true);
      expect((await fetch(a.large.url)).status).toBe(200);
    });
  });

  describe('avatar, logo and moderation', () => {
    const patchMe = (user: TestUser, body: Record<string, unknown>) =>
      http().patch('/v1/me').set(user.auth).send(body).expect(200);

    it('changing the avatar deletes the previous one', async () => {
      const user = await registerUser(app);
      const first = await uploadTestPhoto(app, user.auth);
      const second = await uploadTestPhoto(app, user.auth);
      await patchMe(user, { avatarPhotoId: first.id });

      await patchMe(user, { avatarPhotoId: second.id });

      expect(await rowExists(first.id)).toBe(false);
      expect((await fetch(first.large.url)).status).not.toBe(200);
      expect(await rowExists(second.id)).toBe(true);
    });

    it('removing the avatar (null) deletes it', async () => {
      const user = await registerUser(app);
      const photo = await uploadTestPhoto(app, user.auth);
      await patchMe(user, { avatarPhotoId: photo.id });

      await patchMe(user, { avatarPhotoId: null });

      expect(await rowExists(photo.id)).toBe(false);
      expect((await fetch(photo.large.url)).status).not.toBe(200);
    });

    it('sending the same avatar again keeps it', async () => {
      const user = await registerUser(app);
      const photo = await uploadTestPhoto(app, user.auth);
      await patchMe(user, { avatarPhotoId: photo.id });

      await patchMe(user, { avatarPhotoId: photo.id });

      expect(await rowExists(photo.id)).toBe(true);
      expect((await fetch(photo.large.url)).status).toBe(200);
    });

    it('changing or removing the organization logo deletes the previous one', async () => {
      const user = await registerUser(app);
      const first = await uploadTestPhoto(app, user.auth);
      const second = await uploadTestPhoto(app, user.auth);
      await createTestOrganization(app, user.auth, { logoPhotoId: first.id });
      const patchOrg = (body: Record<string, unknown>) =>
        http()
          .patch('/v1/me/organization')
          .set(user.auth)
          .send(body)
          .expect(200);

      await patchOrg({ logoPhotoId: second.id });
      expect(await rowExists(first.id)).toBe(false);
      expect((await fetch(first.large.url)).status).not.toBe(200);
      expect(await rowExists(second.id)).toBe(true);

      await patchOrg({ logoPhotoId: null });
      expect(await rowExists(second.id)).toBe(false);
    });

    it('same logo again keeps it', async () => {
      const user = await registerUser(app);
      const photo = await uploadTestPhoto(app, user.auth);
      await createTestOrganization(app, user.auth, { logoPhotoId: photo.id });

      await http()
        .patch('/v1/me/organization')
        .set(user.auth)
        .send({ logoPhotoId: photo.id })
        .expect(200);

      expect(await rowExists(photo.id)).toBe(true);
      expect((await fetch(photo.large.url)).status).toBe(200);
    });

    async function sightingAndPostWithPhotos() {
      const finder = await registerUser(app);
      const reporter = await registerUser(app);
      const admin = await registerUser(app);
      await makeAdmin(app, admin.user.id);
      const animal = await createTestAnimal(app, owner.auth);
      const alert = await createTestAlert(app, owner.auth, animal.id);
      const sightingPhoto = await uploadTestPhoto(app, finder.auth);
      const sighting = await createTestSighting(app, finder.auth, alert.id, {
        photoId: sightingPhoto.id,
      });
      const postPhoto = await uploadTestPhoto(app, owner.auth);
      const post = await createTestPost(app, owner.auth, {
        animalIds: [animal.id],
        photoIds: [postPhoto.id],
        caption: 'Denunciada',
      });
      const hide = async (targetType: string, targetId: string) => {
        const filed = await http()
          .post('/v1/reports')
          .set(reporter.auth)
          .send({ targetType, targetId, reason: 'SPAM' })
          .expect(201);
        await http()
          .patch(`/v1/admin/reports/${filed.body.id}`)
          .set(admin.auth)
          .send({ action: 'HIDE_CONTENT' })
          .expect(200);
      };
      return { sighting, sightingPhoto, post, postPhoto, hide };
    }

    it('a moderator hiding a sighting deletes its photo', async () => {
      const { sighting, sightingPhoto, hide } =
        await sightingAndPostWithPhotos();

      await hide('SIGHTING', sighting.id);

      expect(await rowExists(sightingPhoto.id)).toBe(false);
      expect((await fetch(sightingPhoto.large.url)).status).not.toBe(200);
    });

    it('a hidden post keeps its photos', async () => {
      const { post, postPhoto, hide } = await sightingAndPostWithPhotos();

      await hide('POST', post.id);

      expect(await rowExists(postPhoto.id)).toBe(true);
      expect((await fetch(postPhoto.large.url)).status).toBe(200);
    });
  });
});
