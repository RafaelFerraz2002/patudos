import { randomBytes, randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  createUploadResponseSchema,
  photoSchema,
  UPLOAD_MAX_BYTES,
} from '@patudos/shared';
import sharp from 'sharp';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import { registerUser, testJpeg, uploadTestPhoto } from './helpers.js';

describe('media (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  async function createUpload(
    auth: { Authorization: string },
    body: { contentType: string; sizeBytes: number },
  ) {
    const res = await http()
      .post('/v1/uploads')
      .set(auth)
      .send(body)
      .expect(201);
    return createUploadResponseSchema.parse(res.body);
  }

  async function putBytes(
    upload: { uploadUrl: string; headers: Record<string, string> },
    bytes: Buffer,
  ) {
    return fetch(upload.uploadUrl, {
      method: 'PUT',
      headers: upload.headers,
      body: new Uint8Array(bytes),
    });
  }

  it('uploads a JPEG, strips its metadata and serves public WebP variants', async () => {
    const { auth } = await registerUser(app);
    const jpeg = await testJpeg(1600, 900);
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();

    const upload = await createUpload(auth, {
      contentType: 'image/jpeg',
      sizeBytes: jpeg.length,
    });
    expect(upload.headers['content-type']).toBe('image/jpeg');
    expect(new Date(upload.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(upload.uploadUrl).toContain('localhost:9100');

    const put = await putBytes(upload, jpeg);
    expect(put.status).toBe(200);

    const completed = await http()
      .post(`/v1/uploads/${upload.photoId}/complete`)
      .set(auth)
      .expect(200);
    const photo = photoSchema.parse(completed.body);
    expect(photo.id).toBe(upload.photoId);
    expect(photo.thumb).toMatchObject({ width: 320, height: 180 });
    expect(photo.medium).toMatchObject({ width: 1080, height: 608 });
    expect(photo.large).toMatchObject({ width: 1600, height: 900 });

    // Variants are anonymously readable, WebP and metadata-free.
    const res = await fetch(photo.large.url);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/webp');
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(meta.width).toBe(1600);

    // Row is READY with the original's dimensions and the incoming object is gone.
    const row = await prisma.photo.findUniqueOrThrow({
      where: { id: photo.id },
    });
    expect(row).toMatchObject({
      status: 'READY',
      width: 1600,
      height: 900,
      incomingKey: null,
    });
    // complete is idempotent.
    const second = await http()
      .post(`/v1/uploads/${upload.photoId}/complete`)
      .set(auth)
      .expect(200);
    expect(second.body).toEqual(completed.body);

    // GET returns the same DTO.
    const got = await http()
      .get(`/v1/photos/${photo.id}`)
      .set(auth)
      .expect(200);
    expect(got.body).toEqual(completed.body);
  });

  it('hides photos from other users (404 on complete, GET and DELETE)', async () => {
    const owner = await registerUser(app);
    const other = await registerUser(app);
    const photo = await uploadTestPhoto(app, owner.auth);

    // Built lazily: supertest closes its ephemeral server after each request.
    for (const req of [
      () => http().post(`/v1/uploads/${photo.id}/complete`).set(other.auth),
      () => http().get(`/v1/photos/${photo.id}`).set(other.auth),
      () => http().delete(`/v1/photos/${photo.id}`).set(other.auth),
    ]) {
      const res = await req().expect(404);
      expect(res.body.code).toBe('PHOTO_NOT_FOUND');
    }
    // Unknown and malformed ids look exactly the same.
    await http()
      .get(`/v1/photos/${randomUUID()}`)
      .set(owner.auth)
      .expect(404)
      .expect((r) => expect(r.body.code).toBe('PHOTO_NOT_FOUND'));
    await http()
      .get('/v1/photos/not-a-uuid')
      .set(owner.auth)
      .expect(404)
      .expect((r) => expect(r.body.code).toBe('PHOTO_NOT_FOUND'));

    // Still there for the owner.
    await http().get(`/v1/photos/${photo.id}`).set(owner.auth).expect(200);
  });

  it('requires authentication', async () => {
    await http()
      .post('/v1/uploads')
      .send({ contentType: 'image/jpeg', sizeBytes: 10 })
      .expect(401);
    await http().get(`/v1/photos/${randomUUID()}`).expect(401);
  });

  it('rejects complete when nothing was uploaded (422 UPLOAD_MISSING)', async () => {
    const { auth } = await registerUser(app);
    const upload = await createUpload(auth, {
      contentType: 'image/png',
      sizeBytes: 1234,
    });
    const res = await http()
      .post(`/v1/uploads/${upload.photoId}/complete`)
      .set(auth)
      .expect(422);
    expect(res.body.code).toBe('UPLOAD_MISSING');

    // Still pending: GET says not ready, and a later PUT + complete succeeds.
    const notReady = await http()
      .get(`/v1/photos/${upload.photoId}`)
      .set(auth)
      .expect(422);
    expect(notReady.body.code).toBe('PHOTO_NOT_READY');

    const png = await sharp({
      create: { width: 300, height: 200, channels: 4, background: '#0f766e' },
    })
      .png()
      .toBuffer();
    expect((await putBytes(upload, png)).status).toBe(200);
    const done = await http()
      .post(`/v1/uploads/${upload.photoId}/complete`)
      .set(auth)
      .expect(200);
    expect(photoSchema.parse(done.body).large).toMatchObject({
      width: 300,
      height: 200,
    });
  });

  it('marks non-image uploads FAILED (422 INVALID_IMAGE) and drops the original', async () => {
    const { auth } = await registerUser(app);
    const junk = randomBytes(4096);
    const upload = await createUpload(auth, {
      contentType: 'image/jpeg',
      sizeBytes: junk.length,
    });
    expect((await putBytes(upload, junk)).status).toBe(200);

    const res = await http()
      .post(`/v1/uploads/${upload.photoId}/complete`)
      .set(auth)
      .expect(422);
    expect(res.body.code).toBe('INVALID_IMAGE');

    const row = await prisma.photo.findUniqueOrThrow({
      where: { id: upload.photoId },
    });
    expect(row.status).toBe('FAILED');
    expect(row.incomingKey).toBeNull();

    // Second attempt: the object is gone, so it is reported as missing.
    const again = await http()
      .post(`/v1/uploads/${upload.photoId}/complete`)
      .set(auth)
      .expect(422);
    expect(again.body.code).toBe('UPLOAD_MISSING');
  });

  it('validates the upload request (422 VALIDATION_ERROR)', async () => {
    const { auth } = await registerUser(app);
    const tooBig = await http()
      .post('/v1/uploads')
      .set(auth)
      .send({ contentType: 'image/jpeg', sizeBytes: UPLOAD_MAX_BYTES + 1 })
      .expect(422);
    expect(tooBig.body.code).toBe('VALIDATION_ERROR');
    expect(tooBig.body.details).toEqual([
      expect.objectContaining({ field: 'sizeBytes' }),
    ]);

    const badType = await http()
      .post('/v1/uploads')
      .set(auth)
      .send({ contentType: 'image/gif', sizeBytes: 100 })
      .expect(422);
    expect(badType.body.code).toBe('VALIDATION_ERROR');
    expect(badType.body.details).toEqual([
      expect.objectContaining({ field: 'contentType' }),
    ]);

    await http()
      .post('/v1/uploads')
      .set(auth)
      .send({ contentType: 'image/jpeg', sizeBytes: 0 })
      .expect(422);
    await http()
      .post('/v1/uploads')
      .set(auth)
      .send({ contentType: 'image/jpeg', sizeBytes: 10.5 })
      .expect(422);
    await http().post('/v1/uploads').set(auth).send({}).expect(422);
  });

  it('DELETE by the owner removes the row and the public variants', async () => {
    const { auth } = await registerUser(app);
    const photo = await uploadTestPhoto(app, auth);
    expect((await fetch(photo.thumb.url)).status).toBe(200);

    await http().delete(`/v1/photos/${photo.id}`).set(auth).expect(204);

    await http().get(`/v1/photos/${photo.id}`).set(auth).expect(404);
    expect(
      await prisma.photo.findUnique({ where: { id: photo.id } }),
    ).toBeNull();
    for (const url of [photo.thumb.url, photo.medium.url, photo.large.url]) {
      expect((await fetch(url)).status).toBe(404);
    }
    // Deleting twice is a 404 as well.
    await http().delete(`/v1/photos/${photo.id}`).set(auth).expect(404);
  });
});
