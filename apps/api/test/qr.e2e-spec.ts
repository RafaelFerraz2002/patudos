import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  conversationSchema,
  type OwnerAnimal,
  publicQrPageSchema,
  qrInfoSchema,
  qrScanPageSchema,
} from '@patudos/shared';
import request from 'supertest';
import { flushBackgroundJobs } from '../src/common/after-response.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import {
  createReadyPhotoRow,
  createTestAlert,
  createTestAnimal,
  createTestQrScan,
  offsetSpot,
  registerUser,
  remoteSpot,
  TEST_PASSWORD,
  type TestUser,
} from './helpers.js';

const WEB = 'http://localhost:3001';

/** Collects a binary response body (PNG/PDF) into a Buffer (the response is a stream here). */
const binary = (
  res: request.Response,
  cb: (err: Error | null, body: Buffer) => void,
) => {
  const stream = res as unknown as NodeJS.ReadableStream;
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  stream.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('collar QR (e2e)', () => {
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
    overrides: Record<string, unknown> = {},
  ): Promise<{ owner: TestUser; animal: OwnerAnimal }> {
    const owner = await registerUser(app, { displayName: 'Dona do QR' });
    const animal = await createTestAnimal(app, owner.auth, {
      name: 'Farrusco',
      ...overrides,
    });
    return { owner, animal };
  }

  const notificationsOf = (userId: string) =>
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

  const getBinary = (url: string, auth: TestUser['auth']) =>
    http().get(url).set(auth).buffer(true).parse(binary);

  describe('GET /public/qr/:token', () => {
    it('shows the animal without private fields, no alert, and the app link', async () => {
      const microchip = String(
        900_000_000_000_000 + Math.floor(Math.random() * 1e9),
      );
      const { owner, animal } = await ownerWithAnimal({
        microchip,
        photoIds: [],
      });
      await http()
        .patch('/v1/me')
        .set(owner.auth)
        .send({ phone: '+351 911 000 111' })
        .expect(200);

      const res = await http()
        .get(`/v1/public/qr/${animal.qrToken}`)
        .expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const page = publicQrPageSchema.parse(res.body);
      expect(page.animal).toMatchObject({
        id: animal.id,
        name: 'Farrusco',
        owner: { id: owner.user.id },
      });
      expect(page.activeAlert).toBeNull();
      expect(page.appUrl).toBe(`patudos://q/${animal.qrToken}`);
      // The token is only in the URL the visitor already has (and the app deep link to it).
      const { appUrl: _appUrl, ...rest } = res.body as Record<string, unknown>;
      const json = JSON.stringify(rest);
      for (const needle of [
        animal.qrToken,
        microchip,
        '911000111',
        owner.email,
        '"qrToken"',
        '"microchip"',
        '"followersCount"',
      ])
        expect(json.includes(needle), needle).toBe(false);
    });

    it('includes the ACTIVE alert as its public view', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenLocation: remoteSpot(),
      });
      // Even the owner (signed in) gets the public view.
      const page = publicQrPageSchema.parse(
        (
          await http()
            .get(`/v1/public/qr/${animal.qrToken}`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(page.activeAlert).toMatchObject({
        id: alert.id,
        status: 'ACTIVE',
        isMine: false,
        matchesCount: 0,
      });
    });

    it('answers 404 QR_NOT_FOUND for unknown tokens, suspended owners and deleted accounts', async () => {
      const unknown = await http().get('/v1/public/qr/nosuchtoken').expect(404);
      expect(unknown.body.code).toBe('QR_NOT_FOUND');

      const suspended = await ownerWithAnimal();
      await prisma.user.update({
        where: { id: suspended.owner.user.id },
        data: { status: 'SUSPENDED' },
      });
      const res = await http()
        .get(`/v1/public/qr/${suspended.animal.qrToken}`)
        .expect(404);
      expect(res.body.code).toBe('QR_NOT_FOUND');
      await http()
        .post(`/v1/public/qr/${suspended.animal.qrToken}/found`)
        .send({ message: 'Está aqui' })
        .expect(404);

      const deleted = await ownerWithAnimal();
      await http()
        .delete('/v1/me')
        .set(deleted.owner.auth)
        .send({ password: TEST_PASSWORD })
        .expect(204);
      const gone = await http()
        .get(`/v1/public/qr/${deleted.animal.qrToken}`)
        .expect(404);
      expect(gone.body.code).toBe('QR_NOT_FOUND');
    });
  });

  describe('POST /public/qr/:token/found', () => {
    it('stores an anonymous scan and notifies the owner once (no alert: no sighting)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const spot = remoteSpot();
      const id = await createTestQrScan(app, animal.qrToken, {
        message: '  Está comigo no café  ',
        contactPhone: '+351 912 345 678',
        location: spot,
      });
      await flushBackgroundJobs();

      const row = await prisma.qrScan.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        animalId: animal.id,
        scannerId: null,
        message: 'Está comigo no café',
        contactPhone: '+351912345678',
        sightingId: null,
      });
      expect(row.ipHash).toMatch(/^[0-9a-f]{32}$/);

      const notes = await notificationsOf(owner.user.id);
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({
        type: 'QR_SCAN',
        payload: {
          animalId: animal.id,
          scanId: id,
          animalName: 'Farrusco',
          hasContact: true,
        },
      });
    });

    it('anonymous: a phone or a message of 10+ characters (422 CONTACT_REQUIRED); signed in: optional', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const url = `/v1/public/qr/${animal.qrToken}/found`;
      for (const body of [{}, { message: 'Achei-o' }, { message: '   ' }]) {
        const res = await http().post(url).send(body).expect(422);
        expect(res.body.code, JSON.stringify(body)).toBe('CONTACT_REQUIRED');
      }
      await createTestQrScan(app, animal.qrToken, {
        contactPhone: '912 345 678',
      });
      await createTestQrScan(app, animal.qrToken, {
        message: 'Está comigo no café',
      });
      const scanner = await registerUser(app);
      await createTestQrScan(app, animal.qrToken, {}, scanner.auth);
      await flushBackgroundJobs();
      expect(
        await prisma.qrScan.count({ where: { animalId: animal.id } }),
      ).toBe(3);
      expect(await notificationsOf(owner.user.id)).toHaveLength(3);
    });

    it('with an ACTIVE alert also creates one HAVE_IT sighting, still with one notification', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const spot = remoteSpot();
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenLocation: spot,
      });
      await flushBackgroundJobs();
      const before = (await notificationsOf(owner.user.id)).length;

      const scanner = await registerUser(app, { displayName: 'Leitor' });
      const where = offsetSpot(spot, 500);
      const id = await createTestQrScan(
        app,
        animal.qrToken,
        { message: 'Encontrei-o', location: where },
        scanner.auth,
      );
      await flushBackgroundJobs();

      const row = await prisma.qrScan.findUniqueOrThrow({ where: { id } });
      expect(row.scannerId).toBe(scanner.user.id);
      expect(row.ipHash).toBeNull();
      const sightings = await prisma.sighting.findMany({
        where: { alertId: alert.id },
      });
      expect(sightings).toHaveLength(1);
      expect(sightings[0]).toMatchObject({
        id: row.sightingId,
        kind: 'HAVE_IT',
        reporterId: scanner.user.id,
        note: 'Encontrei-o',
        locationProvided: true,
      });

      const notes = (await notificationsOf(owner.user.id)).slice(before);
      expect(notes.map((n) => n.type)).toEqual(['QR_SCAN']);
      // The tap opens the alert on this find.
      expect(notes[0]!.payload).toMatchObject({
        hasContact: false,
        alertId: alert.id,
        sightingId: row.sightingId,
      });

      // Anonymous, without a location: the sighting goes on the alert's last-seen point.
      const anon = await createTestQrScan(app, animal.qrToken, {});
      const anonRow = await prisma.qrScan.findUniqueOrThrow({
        where: { id: anon },
      });
      expect(anonRow.sightingId).toBeTruthy();
      const own = await http()
        .get(`/v1/alerts/${alert.id}/sightings`)
        .set(owner.auth)
        .expect(200);
      const haveIt = (
        own.body.items as {
          id: string;
          location: typeof spot;
          locationProvided: boolean;
        }[]
      ).find((s) => s.id === anonRow.sightingId);
      expect(haveIt?.location.lat).toBeCloseTo(spot.lat, 6);
      expect(haveIt?.location.lng).toBeCloseTo(spot.lng, 6);
      // A placeholder, not where the animal is: the trail skips it.
      expect(haveIt?.locationProvided).toBe(false);
    });

    it('ignores a filled honeypot (204, nothing stored)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      await http()
        .post(`/v1/public/qr/${animal.qrToken}/found`)
        .send({ message: 'spam', website: 'http://spam.example' })
        .expect(204);
      await flushBackgroundJobs();
      expect(
        await prisma.qrScan.count({ where: { animalId: animal.id } }),
      ).toBe(0);
      expect(await notificationsOf(owner.user.id)).toHaveLength(0);
    });

    it('validates the body (422)', async () => {
      const { animal } = await ownerWithAnimal();
      const res = await http()
        .post(`/v1/public/qr/${animal.qrToken}/found`)
        .send({ message: 'x'.repeat(501), contactPhone: 'abc' })
        .expect(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      const fields = (res.body.details as { field: string }[]).map(
        (d) => d.field,
      );
      expect(fields).toEqual(
        expect.arrayContaining(['message', 'contactPhone']),
      );
    });

    it('lets the owner test their own tag without notifying anyone or sighting their alert', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenLocation: remoteSpot(),
      });
      await flushBackgroundJobs();
      const before = (await notificationsOf(owner.user.id)).length;
      const id = await createTestQrScan(app, animal.qrToken, {}, owner.auth);
      await flushBackgroundJobs();
      const row = await prisma.qrScan.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ scannerId: owner.user.id, sightingId: null });
      expect(
        await prisma.sighting.count({ where: { alertId: alert.id } }),
      ).toBe(0);
      expect(await notificationsOf(owner.user.id)).toHaveLength(before);
    });

    it('a scanner blocked either way still sees the page but cannot send a find (404)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const blocked = await registerUser(app);
      await http()
        .post(`/v1/users/${blocked.user.id}/block`)
        .set(owner.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      await http()
        .get(`/v1/public/qr/${animal.qrToken}`)
        .set(blocked.auth)
        .expect(200);
      const res = await http()
        .post(`/v1/public/qr/${animal.qrToken}/found`)
        .set(blocked.auth)
        .send({ message: 'Olá' })
        .expect(404);
      expect(res.body.code).toBe('QR_NOT_FOUND');
      expect(
        await prisma.qrScan.count({ where: { animalId: animal.id } }),
      ).toBe(0);
    });
  });

  describe('owner routes', () => {
    it('GET /animals/:id/qr returns the token, the web URL and the API paths', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const info = qrInfoSchema.parse(
        (
          await http()
            .get(`/v1/animals/${animal.id}/qr`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(info).toEqual({
        token: animal.qrToken,
        url: `${WEB}/q/${animal.qrToken}`,
        pngUrl: `/v1/animals/${animal.id}/qr.png`,
        pdfUrl: `/v1/animals/${animal.id}/qr.pdf`,
        scansCount: 0,
        lastScanAt: null,
      });
      await createTestQrScan(app, animal.qrToken, {
        message: 'Olá, encontrei-o',
      });
      const after = qrInfoSchema.parse(
        (
          await http()
            .get(`/v1/animals/${animal.id}/qr`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(after.scansCount).toBe(1);
      expect(after.lastScanAt).not.toBeNull();
    });

    it('serves the PNG and the PDF tag, never cached', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const png = await getBinary(
        `/v1/animals/${animal.id}/qr.png`,
        owner.auth,
      ).expect(200);
      expect(png.headers['content-type']).toBe('image/png');
      expect(png.headers['cache-control']).toBe('private, no-store');
      const pngBody = png.body as Buffer;
      expect(pngBody.subarray(1, 4).toString()).toBe('PNG');
      expect(pngBody.readUInt32BE(16)).toBe(1024);

      const pdf = await getBinary(
        `/v1/animals/${animal.id}/qr.pdf`,
        owner.auth,
      ).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.headers['cache-control']).toBe('private, no-store');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('answers 404 ANIMAL_NOT_FOUND to anyone but the owner, and 401 anonymously', async () => {
      const { animal } = await ownerWithAnimal();
      const other = await registerUser(app);
      const urls = [
        ['get', `/v1/animals/${animal.id}/qr`],
        ['get', `/v1/animals/${animal.id}/qr.png`],
        ['get', `/v1/animals/${animal.id}/qr.pdf`],
        ['post', `/v1/animals/${animal.id}/qr/regenerate`],
        ['get', `/v1/animals/${animal.id}/qr/scans`],
        ['get', `/v1/animals/${randomUUID()}/qr`],
        ['get', '/v1/animals/not-a-uuid/qr'],
      ] as const;
      for (const [method, url] of urls) {
        const res = await http()[method](url).set(other.auth).expect(404);
        expect(res.body.code, url).toBe('ANIMAL_NOT_FOUND');
        await http()[method](url).expect(401);
      }
      // Nothing changed for the owner.
      const row = await prisma.animal.findUniqueOrThrow({
        where: { id: animal.id },
      });
      expect(row.qrToken).toBe(animal.qrToken);
    });

    it('regenerate invalidates the old token at once and changes the PNG', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const oldPng = (
        await getBinary(`/v1/animals/${animal.id}/qr.png`, owner.auth).expect(
          200,
        )
      ).body as Buffer;

      const info = qrInfoSchema.parse(
        (
          await http()
            .post(`/v1/animals/${animal.id}/qr/regenerate`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(info.token).not.toBe(animal.qrToken);
      expect(info.token).toMatch(/^[a-z2-7]{20}$/);
      expect(info.url).toBe(`${WEB}/q/${info.token}`);

      const old = await http()
        .get(`/v1/public/qr/${animal.qrToken}`)
        .expect(404);
      expect(old.body.code).toBe('QR_NOT_FOUND');
      await http()
        .post(`/v1/public/qr/${animal.qrToken}/found`)
        .send({})
        .expect(404);
      await http().get(`/v1/public/qr/${info.token}`).expect(200);

      const newPng = (
        await getBinary(`/v1/animals/${animal.id}/qr.png`, owner.auth).expect(
          200,
        )
      ).body as Buffer;
      expect(newPng.equals(oldPng)).toBe(false);
      const own = await http()
        .get(`/v1/animals/${animal.id}`)
        .set(owner.auth)
        .expect(200);
      expect(own.body.qrToken).toBe(info.token);
    });

    it('lists scans newest first with exact points and phones, paginated', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const scanner = await registerUser(app, { displayName: 'Leitora' });
      const spot = remoteSpot();
      const first = await createTestQrScan(app, animal.qrToken, {
        message: 'Primeiro',
        contactPhone: '+351 913 000 001',
        location: spot,
      });
      const second = await createTestQrScan(
        app,
        animal.qrToken,
        { message: 'Segundo' },
        scanner.auth,
      );
      const third = await createTestQrScan(app, animal.qrToken, {
        message: 'Terceiro aviso',
      });

      const page1 = qrScanPageSchema.parse(
        (
          await http()
            .get(`/v1/animals/${animal.id}/qr/scans?limit=2`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(page1.items.map((s) => s.id)).toEqual([third, second]);
      expect(page1.nextCursor).toBeTruthy();
      expect(page1.items[0]!.scanner).toBeNull();
      expect(page1.items[1]!.scanner).toMatchObject({
        id: scanner.user.id,
        displayName: 'Leitora',
      });

      const page2 = qrScanPageSchema.parse(
        (
          await http()
            .get(
              `/v1/animals/${animal.id}/qr/scans?limit=2&cursor=${page1.nextCursor}`,
            )
            .set(owner.auth)
            .expect(200)
        ).body,
      );
      expect(page2.nextCursor).toBeNull();
      expect(page2.items).toHaveLength(1);
      expect(page2.items[0]).toMatchObject({
        id: first,
        animalId: animal.id,
        message: 'Primeiro',
        contactPhone: '+351913000001',
        sightingId: null,
      });
      expect(page2.items[0]!.location!.lat).toBeCloseTo(spot.lat, 6);
      expect(page2.items[0]!.location!.lng).toBeCloseTo(spot.lng, 6);

      // The scanner never sees them (not the owner).
      await http()
        .get(`/v1/animals/${animal.id}/qr/scans`)
        .set(scanner.auth)
        .expect(404);
    });
  });

  describe('scans inbox and scanners', () => {
    const scansOf = async (owner: TestUser, animalId: string) =>
      qrScanPageSchema.parse(
        (
          await http()
            .get(`/v1/animals/${animalId}/qr/scans`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );
    const infoOf = async (owner: TestUser, animalId: string) =>
      qrInfoSchema.parse(
        (
          await http()
            .get(`/v1/animals/${animalId}/qr`)
            .set(owner.auth)
            .expect(200)
        ).body,
      );

    it('hides scans by users blocked either way from the list and the counts', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const anon = await createTestQrScan(app, animal.qrToken, {});
      const scanner = await registerUser(app);
      await createTestQrScan(app, animal.qrToken, {}, scanner.auth);
      expect((await infoOf(owner, animal.id)).scansCount).toBe(2);

      await http()
        .post(`/v1/users/${scanner.user.id}/block`)
        .set(owner.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const page = await scansOf(owner, animal.id);
      expect(page.items.map((s) => s.id)).toEqual([anon]);
      const info = await infoOf(owner, animal.id);
      expect(info.scansCount).toBe(1);
      expect(info.lastScanAt).toBe(page.items[0]!.createdAt);
    });

    it('a deleted scanner: the find stays, but their phone, message and location are erased (here and on the HAVE_IT sighting)', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const spot = remoteSpot();
      const alert = await createTestAlert(app, owner.auth, animal.id, {
        lastSeenLocation: spot,
      });
      const scanner = await registerUser(app);
      const where = offsetSpot(spot, 700);
      const id = await createTestQrScan(
        app,
        animal.qrToken,
        {
          message: 'Está comigo, Rua X 12',
          contactPhone: '+351912345678',
          location: where,
        },
        scanner.auth,
      );
      // Someone else's find on the same animal is untouched.
      const other = await registerUser(app);
      const otherId = await createTestQrScan(
        app,
        animal.qrToken,
        { message: 'Outro', contactPhone: '+351934567890', location: where },
        other.auth,
      );
      await flushBackgroundJobs();
      const sightingId = (
        await prisma.qrScan.findUniqueOrThrow({ where: { id } })
      ).sightingId!;
      expect(sightingId).toBeTruthy();

      await http()
        .delete('/v1/me')
        .set(scanner.auth)
        .send({ password: TEST_PASSWORD })
        .expect(204);

      const page = await scansOf(owner, animal.id);
      expect(page.items.find((i) => i.id === id)).toMatchObject({
        id,
        scanner: null,
        message: null,
        contactPhone: null,
        location: null,
        sightingId,
      });
      expect(page.items.find((i) => i.id === otherId)).toMatchObject({
        message: 'Outro',
        contactPhone: '+351934567890',
        location: expect.objectContaining({ lat: expect.any(Number) }),
      });

      const sighting = await prisma.sighting.findUniqueOrThrow({
        where: { id: sightingId },
      });
      expect(sighting).toMatchObject({
        kind: 'HAVE_IT',
        reporterId: null,
        note: null,
        contactPhone: null,
        ipHash: null,
      });
      const [points] = await prisma.$queryRaw<{ same: boolean }[]>`
        SELECT ST_Equals(location::geometry, "publicLocation"::geometry) AS same
        FROM "Sighting" WHERE id = ${sightingId}::uuid`;
      expect(points!.same).toBe(true);
      // The owner still sees that someone had the animal, without the exact point.
      const own = await http()
        .get(`/v1/alerts/${alert.id}/sightings`)
        .set(owner.auth)
        .expect(200);
      const item = (
        own.body.items as {
          id: string;
          location: { lat: number; lng: number };
          contactPhone: string | null;
          note: string | null;
        }[]
      ).find((i) => i.id === sightingId)!;
      expect(item).toMatchObject({ contactPhone: null, note: null });
      expect(item.location).not.toEqual(where);
    });
  });

  describe('chat about a QR find (QR_SCAN)', () => {
    const start = (user: TestUser, contextId: string) =>
      http()
        .post('/v1/conversations')
        .set(user.auth)
        .send({ contextType: 'QR_SCAN', contextId });

    it('the scanner talks to the owner about their own find', async () => {
      const photoOwner = await registerUser(app);
      const photoId = await createReadyPhotoRow(app, photoOwner.user.id);
      const animal = await createTestAnimal(app, photoOwner.auth, {
        name: 'Tareco',
        photoIds: [photoId],
      });
      const scanner = await registerUser(app);
      const scanId = await createTestQrScan(
        app,
        animal.qrToken,
        {},
        scanner.auth,
      );

      const res = await start(scanner, scanId).expect(201);
      const conv = conversationSchema.parse(res.body);
      expect(conv).toMatchObject({
        contextType: 'QR_SCAN',
        contextId: scanId,
        contextTitle: 'Tareco',
      });
      expect(conv.contextThumb).not.toBeNull();
      // Same scan again: the existing conversation.
      const again = await start(scanner, scanId).expect(200);
      expect(again.body.id).toBe(conv.id);
      // The owner sees it too, with the same context.
      const own = await http()
        .get(`/v1/conversations/${conv.id}`)
        .set(photoOwner.auth)
        .expect(200);
      expect(own.body.contextTitle).toBe('Tareco');
    });

    it("needs the caller's own scan: animal id, unknown id, anonymous or someone else's scan → 404", async () => {
      const { animal } = await ownerWithAnimal();
      const scanner = await registerUser(app);
      const theirs = await createTestQrScan(
        app,
        animal.qrToken,
        {},
        scanner.auth,
      );
      const anonymous = await createTestQrScan(app, animal.qrToken, {});
      const intruder = await registerUser(app);
      // The intruder never scanned: nothing reaches the owner from public ids.
      for (const contextId of [animal.id, randomUUID(), anonymous, theirs]) {
        const res = await start(intruder, contextId).expect(404);
        expect(res.body.code, contextId).toBe('CONTEXT_NOT_FOUND');
      }
    });

    it('owner self-scan → 422, blocked either way → 404 CONTEXT_NOT_FOUND', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const selfScan = await createTestQrScan(
        app,
        animal.qrToken,
        {},
        owner.auth,
      );
      const self = await start(owner, selfScan).expect(422);
      expect(self.body.code).toBe('CANNOT_CHAT_WITH_SELF');

      // Scanned first, then blocked the owner.
      const blocker = await registerUser(app);
      const blockerScan = await createTestQrScan(
        app,
        animal.qrToken,
        {},
        blocker.auth,
      );
      await http()
        .post(`/v1/users/${owner.user.id}/block`)
        .set(blocker.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const blockedA = await start(blocker, blockerScan).expect(404);
      expect(blockedA.body.code).toBe('CONTEXT_NOT_FOUND');

      // Scanned first, then blocked by the owner.
      const blocked = await registerUser(app);
      const blockedScan = await createTestQrScan(
        app,
        animal.qrToken,
        {},
        blocked.auth,
      );
      await http()
        .post(`/v1/users/${blocked.user.id}/block`)
        .set(owner.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const blockedB = await start(blocked, blockedScan).expect(404);
      expect(blockedB.body.code).toBe('CONTEXT_NOT_FOUND');
    });

    it('the animal owner starts the same conversation from a signed-in scan', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const scanner = await registerUser(app, { displayName: 'Rui Leitor' });
      const scanId = await createTestQrScan(
        app,
        animal.qrToken,
        { message: 'Está comigo na Rua X' },
        scanner.auth,
      );

      // The owner goes first: 201, the counterpart is the scanner.
      const res = await start(owner, scanId).expect(201);
      const conv = conversationSchema.parse(res.body);
      expect(conv).toMatchObject({ contextType: 'QR_SCAN', contextId: scanId });
      expect(conv.other?.id).toBe(scanner.user.id);
      // Either side again → the same conversation (one key for both directions).
      expect((await start(owner, scanId).expect(200)).body.id).toBe(conv.id);
      const theirs = await start(scanner, scanId).expect(200);
      expect(theirs.body.id).toBe(conv.id);
      expect(theirs.body.other.id).toBe(owner.user.id);
    });

    it('owner start: anonymous scan, a third user or a block → 404 CONTEXT_NOT_FOUND', async () => {
      const { owner, animal } = await ownerWithAnimal();
      const anonymous = await createTestQrScan(app, animal.qrToken, {
        message: 'Encontrei-o no parque',
      });
      const anon = await start(owner, anonymous).expect(404);
      expect(anon.body.code).toBe('CONTEXT_NOT_FOUND');

      const scanner = await registerUser(app);
      const scanId = await createTestQrScan(
        app,
        animal.qrToken,
        {},
        scanner.auth,
      );
      const intruder = await registerUser(app);
      const third = await start(intruder, scanId).expect(404);
      expect(third.body.code).toBe('CONTEXT_NOT_FOUND');

      await http()
        .post(`/v1/users/${scanner.user.id}/block`)
        .set(owner.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const blocked = await start(owner, scanId).expect(404);
      expect(blocked.body.code).toBe('CONTEXT_NOT_FOUND');

      const other = await registerUser(app);
      const otherScan = await createTestQrScan(
        app,
        animal.qrToken,
        {},
        other.auth,
      );
      await http()
        .post(`/v1/users/${owner.user.id}/block`)
        .set(other.auth)
        .expect((r) => expect(r.status).toBeLessThan(300));
      const blockedBy = await start(owner, otherScan).expect(404);
      expect(blockedBy.body.code).toBe('CONTEXT_NOT_FOUND');
    });
  });

  it('GET /me/export lists the scans of my animals and the ones I sent', async () => {
    const { owner, animal } = await ownerWithAnimal();
    const scanner = await registerUser(app);
    const spot = remoteSpot();
    const id = await createTestQrScan(
      app,
      animal.qrToken,
      { message: 'Achei-o', contactPhone: '+351 914 000 002', location: spot },
      scanner.auth,
    );

    const mine = (await http().get('/v1/me/export').set(owner.auth).expect(200))
      .body as { qrScans: Record<string, unknown>[] };
    expect(mine.qrScans).toEqual([
      expect.objectContaining({
        id,
        role: 'OWNER',
        animalId: animal.id,
        message: 'Achei-o',
      }),
    ]);
    // The scanner's contact details are their personal data, not the owner's.
    expect(JSON.stringify(mine.qrScans)).not.toContain('914000002');

    const theirs = (
      await http().get('/v1/me/export').set(scanner.auth).expect(200)
    ).body as { qrScans: Record<string, unknown>[] };
    expect(theirs.qrScans).toEqual([
      expect.objectContaining({
        id,
        role: 'SCANNER',
        contactPhone: '+351914000002',
        location: {
          lat: expect.closeTo(spot.lat, 6),
          lng: expect.closeTo(spot.lng, 6),
        },
      }),
    ]);
  });
});
