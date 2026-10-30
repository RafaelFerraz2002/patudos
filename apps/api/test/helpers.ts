import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  type Alert,
  type AuthTokens,
  type Conversation,
  type Match,
  type FoundReport,
  type Message,
  type OwnOrganization,
  type OwnerAnimal,
  type Photo,
  type Post,
  type PrivateUser,
  type Sighting,
  LEGAL_VERSION,
} from '@patudos/shared';
import sharp from 'sharp';
import request from 'supertest';

export const TEST_PASSWORD = 'correct-horse-battery';

export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}-${randomUUID().slice(0, 8)}@e2e.patudos.test`;
}

export interface TestUser {
  user: PrivateUser;
  tokens: AuthTokens;
  email: string;
  password: string;
  /** Header object to spread into `.set(...)`. */
  auth: { Authorization: string };
}

/** Registers a fresh user through the real endpoint and returns everything needed to act as them. */
export async function registerUser(
  app: INestApplication,
  overrides: { email?: string; password?: string; displayName?: string } = {},
): Promise<TestUser> {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? TEST_PASSWORD;
  const res = await request(app.getHttpServer())
    .post('/v1/auth/register')
    .send({
      email,
      password,
      displayName: overrides.displayName ?? 'E2E User',
      termsVersion: LEGAL_VERSION,
    })
    .expect(201);
  return {
    user: res.body.user,
    tokens: res.body.tokens,
    email,
    password,
    auth: { Authorization: `Bearer ${res.body.tokens.accessToken}` },
  };
}

const MAILPIT_API = 'http://localhost:8125/api/v1';

/** Reads the latest email sent to `to` from the test Mailpit and returns its text body. */
export async function latestMailText(to: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(
      `${MAILPIT_API}/search?query=${encodeURIComponent(`to:${to}`)}`,
    );
    const list = (await search.json()) as { messages: { ID: string }[] };
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = await fetch(`${MAILPIT_API}/message/${id}`);
      const body = (await msg.json()) as { Text: string };
      return body.Text;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no email for ${to} in Mailpit`);
}

/** Small JPEG (with EXIF/GPS tags, like a phone camera) for upload tests. */
export async function testJpeg(
  width = 640,
  height = 480,
  background = '#c2410c',
): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background } })
    .jpeg()
    .withExif({
      IFD0: { Copyright: 'test', ImageDescription: 'gps-test' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '41/1 9/1 0/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '8/1 36/1 0/1',
      },
    })
    .toBuffer();
}

/** Runs the create → PUT → complete upload flow and returns the READY photo. */
export async function uploadTestPhoto(
  app: INestApplication,
  auth: TestUser['auth'],
  bytes?: Buffer,
  contentType = 'image/jpeg',
): Promise<Photo> {
  const body = bytes ?? (await testJpeg());
  const created = await request(app.getHttpServer())
    .post('/v1/uploads')
    .set(auth)
    .send({ contentType, sizeBytes: body.length })
    .expect(201);
  const put = await fetch(created.body.uploadUrl, {
    method: 'PUT',
    headers: created.body.headers,
    body: new Uint8Array(body),
  });
  if (!put.ok) throw new Error(`upload PUT failed: ${put.status}`);
  const completed = await request(app.getHttpServer())
    .post(`/v1/uploads/${created.body.photoId}/complete`)
    .set(auth)
    .expect(200);
  return completed.body as Photo;
}

/** Creates an animal for `auth`'s user through the real endpoint. Returns the owner DTO. */
export async function createTestAnimal(
  app: INestApplication,
  auth: { Authorization: string },
  overrides: Record<string, unknown> = {},
): Promise<OwnerAnimal> {
  const res = await request(app.getHttpServer())
    .post('/v1/animals')
    .set(auth)
    .send({
      name: 'Bolinhas',
      species: 'DOG',
      sex: 'MALE',
      size: 'MEDIUM',
      colors: ['BLACK', 'WHITE'],
      ...overrides,
    })
    .expect(201);
  return res.body as OwnerAnimal;
}

/** Promotes a user to ADMIN directly in the database (no endpoint does this on purpose). */
export async function makeAdmin(
  app: INestApplication,
  userId: string,
): Promise<void> {
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  await app
    .get(PrismaService)
    .user.update({ where: { id: userId }, data: { role: 'ADMIN' } });
}

// ---------- posts ----------

/** Inserts a READY photo row directly (no upload), as the media pipeline would leave it. */
export async function createReadyPhotoRow(
  app: INestApplication,
  ownerId: string,
): Promise<string> {
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const key = `photos/${randomUUID()}`;
  const photo = await app.get(PrismaService).photo.create({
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

/** Creates a post through the real endpoint (counts against the 20/min throttle). */
export async function createTestPost(
  app: INestApplication,
  auth: { Authorization: string },
  body: Record<string, unknown>,
): Promise<Post> {
  const res = await request(app.getHttpServer())
    .post('/v1/posts')
    .set(auth)
    .send(body)
    .expect(201);
  return res.body as Post;
}

/**
 * Inserts a post row directly (for bulk fixtures; bypasses the throttle and the
 * postsCount bookkeeping). `createdAt` lets tests build a deterministic timeline.
 */
export async function insertTestPost(
  app: INestApplication,
  data: {
    authorId: string;
    animalIds: string[];
    photoIds: string[];
    caption?: string;
    visibility?: 'PUBLIC' | 'FOLLOWERS';
    createdAt?: Date;
  },
): Promise<string> {
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const post = await app.get(PrismaService).post.create({
    data: {
      authorId: data.authorId,
      caption: data.caption ?? '',
      visibility: data.visibility ?? 'PUBLIC',
      createdAt: data.createdAt,
      animals: { create: data.animalIds.map((animalId) => ({ animalId })) },
      photos: {
        create: data.photoIds.map((photoId, position) => ({
          photoId,
          position,
        })),
      },
    },
    select: { id: true },
  });
  return post.id;
}

// ---------- lost & found ----------

/** An ISO timestamp `minutes` in the past (default: one hour ago). */
export function minutesAgo(minutes = 60): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/** Creates a lost alert for `animalId` through the real endpoint. Returns the alert DTO. */
export async function createTestAlert(
  app: INestApplication,
  auth: { Authorization: string },
  animalId: string,
  overrides: Record<string, unknown> = {},
): Promise<Alert> {
  const res = await request(app.getHttpServer())
    .post('/v1/alerts')
    .set(auth)
    .send({
      animalId,
      lastSeenAt: minutesAgo(),
      lastSeenLocation: { lat: 41.1579, lng: -8.6291 },
      description: 'Fugiu no parque',
      ...overrides,
    })
    .expect(201);
  return res.body as Alert;
}

/** Reports a sighting on `alertId` through the real endpoint. Returns the sighting DTO. */
export async function createTestSighting(
  app: INestApplication,
  auth: { Authorization: string },
  alertId: string,
  overrides: Record<string, unknown> = {},
): Promise<Sighting> {
  const res = await request(app.getHttpServer())
    .post(`/v1/alerts/${alertId}/sightings`)
    .set(auth)
    .send({
      seenAt: minutesAgo(30),
      location: { lat: 41.16, lng: -8.63 },
      note: 'Vi-o perto do café',
      ...overrides,
    })
    .expect(201);
  return res.body as Sighting;
}

/**
 * Creates a found report for `auth`'s user through the real endpoint (201). The default
 * point is a random spot in the mid-Atlantic, so a report created without `location`
 * never matches the Porto alerts other suites create. Returns `{ report, matches }`.
 */
export async function createTestFoundReport(
  app: INestApplication,
  auth: { Authorization: string },
  overrides: Record<string, unknown> = {},
): Promise<{ report: FoundReport; matches: Match[] }> {
  const res = await request(app.getHttpServer())
    .post('/v1/found-reports')
    .set(auth)
    .send({
      species: 'DOG',
      size: 'MEDIUM',
      colors: ['BLACK', 'WHITE'],
      sex: 'MALE',
      custody: 'WITH_ME',
      note: 'Encontrado junto ao rio',
      location: {
        lat: 30 + Math.random() * 5,
        lng: -40 + Math.random() * 5,
      },
      foundAt: minutesAgo(10),
      ...overrides,
    })
    .expect(201);
  return res.body as { report: FoundReport; matches: Match[] };
}

// ---------- chat ----------

/**
 * `auth`'s user starts (or reopens) a conversation about someone else's alert / found report,
 * or about one of their own collar QR finds (`QR_SCAN`: `contextId` = their QrScan id).
 */
export async function createTestConversation(
  app: INestApplication,
  auth: { Authorization: string },
  contextType: 'ALERT' | 'FOUND_REPORT' | 'QR_SCAN',
  contextId: string,
): Promise<Conversation> {
  const res = await request(app.getHttpServer())
    .post('/v1/conversations')
    .set(auth)
    .send({ contextType, contextId })
    .expect((r) => {
      if (r.status !== 201 && r.status !== 200)
        throw new Error(`start conversation: ${r.status} ${r.text}`);
    });
  return res.body as Conversation;
}

/** Sends a message through the real endpoint (201). */
export async function sendTestMessage(
  app: INestApplication,
  auth: { Authorization: string },
  conversationId: string,
  body: string,
): Promise<Message> {
  const res = await request(app.getHttpServer())
    .post(`/v1/conversations/${conversationId}/messages`)
    .set(auth)
    .send({ body })
    .expect(201);
  return res.body as Message;
}

// ---------- map & public ----------

/**
 * A random spot north of 55°N, far from the Portuguese fixtures (Porto/Lisboa) and from the
 * matching suite's spots (south of 30°N), so map and nearby queries around it only see the
 * fixtures the calling test created — even with E2E_KEEP_DB leftovers from earlier runs.
 */
export function remoteSpot(): { lat: number; lng: number } {
  return { lat: 55 + Math.random() * 10, lng: -150 + Math.random() * 300 };
}

/** A point `metres` north and `eastMetres` east of `p` (approximate; fine for fixtures). */
export function offsetSpot(
  p: { lat: number; lng: number },
  metres: number,
  eastMetres = 0,
): { lat: number; lng: number } {
  const lat = p.lat + metres / 111_320;
  const lng =
    p.lng + eastMetres / (111_320 * Math.cos((p.lat * Math.PI) / 180));
  return { lat, lng };
}

/** `bbox` query value ("minLng,minLat,maxLng,maxLat") of `halfDeg`° around `p`. */
export function bboxAround(
  p: { lat: number; lng: number },
  halfDeg = 0.1,
): string {
  return [
    p.lng - halfDeg,
    p.lat - halfDeg,
    p.lng + halfDeg,
    p.lat + halfDeg,
  ].join(',');
}

/** An anonymous "Vi este animal" through the public web endpoint (201). Returns the new id. */
export async function createPublicSighting(
  app: INestApplication,
  slug: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post(`/v1/public/alerts/${slug}/sightings`)
    .send({
      seenAt: minutesAgo(20),
      location: { lat: 41.16, lng: -8.63 },
      note: 'Vi-o a correr na rua',
      ...overrides,
    })
    .expect(201);
  return (res.body as { id: string }).id;
}

// ---------- collar QR ----------

/**
 * "Encontrei este animal" through the public QR endpoint (201), anonymous unless `auth` is
 * given. An anonymous find needs a phone or a 10+ character message (CONTACT_REQUIRED): when
 * the body has neither, a default message is added. Returns the new scan id.
 */
export async function createTestQrScan(
  app: INestApplication,
  token: string,
  body: Record<string, unknown> = {},
  auth?: { Authorization: string },
): Promise<string> {
  const req = request(app.getHttpServer()).post(`/v1/public/qr/${token}/found`);
  if (auth) req.set(auth);
  const needsContact =
    !auth && !('message' in body) && !('contactPhone' in body);
  const res = await req
    .send(needsContact ? { message: 'Encontrei-o na rua', ...body } : body)
    .expect(201);
  return (res.body as { id: string }).id;
}

// ---------- organizations ----------

/** A valid organization request body at `location` (a random remote spot by default). */
export function organizationBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    kind: 'SHELTER',
    name: `Abrigo E2E ${randomUUID().slice(0, 6)}`,
    description: 'Recolhemos cães e gatos.',
    addressText: 'Rua do Teste, 1, Porto',
    location: remoteSpot(),
    phone: '+351 200 000 009',
    website: 'https://example.org/abrigo',
    contactEmail: 'abrigo@example.org',
    openingHours: 'Seg–Sex 10h–18h\nSáb 10h–13h',
    nif: '123456789',
    ...overrides,
  };
}

/** `POST /me/organization` (201). Returns the PENDING organization. */
export async function createTestOrganization(
  app: INestApplication,
  auth: { Authorization: string },
  overrides: Record<string, unknown> = {},
): Promise<OwnOrganization> {
  const res = await request(app.getHttpServer())
    .post('/v1/me/organization')
    .set(auth)
    .send(organizationBody(overrides))
    .expect(201);
  return res.body as OwnOrganization;
}

/** An admin approves (or rejects) the organization through the real endpoint (200). */
export async function reviewTestOrganization(
  app: INestApplication,
  adminAuth: { Authorization: string },
  organizationId: string,
  body: { action: 'APPROVE' | 'REJECT'; reason?: string } = {
    action: 'APPROVE',
  },
): Promise<OwnOrganization> {
  // Like the admin screen: approve the version just read.
  const seen = await request(app.getHttpServer())
    .get(`/v1/admin/organizations/${organizationId}`)
    .set(adminAuth)
    .expect(200);
  const res = await request(app.getHttpServer())
    .patch(`/v1/admin/organizations/${organizationId}`)
    .set(adminAuth)
    .send(
      body.action === 'APPROVE'
        ? { ...body, expectedUpdatedAt: seen.body.updatedAt as string }
        : body,
    )
    .expect(200);
  return res.body as OwnOrganization;
}
