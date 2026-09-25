import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  type AuthTokens,
  type OwnerAnimal,
  type Photo,
  type PrivateUser,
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
    .send({ email, password, displayName: overrides.displayName ?? 'E2E User' })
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
