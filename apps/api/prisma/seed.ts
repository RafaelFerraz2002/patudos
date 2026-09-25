/**
 * Development seed: users, animals and generated placeholder photos across Porto, Lisboa and
 * Amarante. Idempotent — re-running updates users and skips animals that already exist.
 * Needs the API environment (apps/api/.env) with a reachable database and object store.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import sharp from 'sharp';
import { AppModule } from '../src/app.module.js';
import { PasswordService } from '../src/auth/password.service.js';
import { processImage } from '../src/media/image-processor.js';
import { MediaService } from '../src/media/media.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { BREEDS } from './data/breeds.js';
import {
  SEED_PASSWORD,
  SEED_USERS,
  type SeedAnimal,
} from './data/seed-users.js';

/** A friendly paw-print placeholder so seeded profiles look like real photos in lists. */
async function pawImage(
  [bg, fg]: [string, string],
  seed: number,
): Promise<Buffer> {
  const w = 1200;
  const h = seed % 2 === 0 ? 1200 : 900;
  const cx = w / 2 + ((seed * 37) % 120) - 60;
  const cy = h / 2 + ((seed * 53) % 100) - 50;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <defs><radialGradient id="g" cx="30%" cy="30%"><stop offset="0%" stop-color="${bg}" stop-opacity="0.75"/><stop offset="100%" stop-color="${bg}"/></radialGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <g fill="${fg}" opacity="0.92" transform="translate(${cx} ${cy}) rotate(${((seed * 17) % 40) - 20})">
        <ellipse cx="0" cy="90" rx="150" ry="120"/>
        <ellipse cx="-150" cy="-40" rx="55" ry="75"/>
        <ellipse cx="-55" cy="-120" rx="55" ry="75"/>
        <ellipse cx="55" cy="-120" rx="55" ry="75"/>
        <ellipse cx="150" cy="-40" rx="55" ry="75"/>
      </g>
    </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['warn', 'error'],
  });
  const prisma = app.get(PrismaService);
  const media = app.get(MediaService);
  const passwords = app.get(PasswordService);

  try {
    await prisma.breed.createMany({ data: BREEDS, skipDuplicates: true });
    const breeds = await prisma.breed.findMany();
    const breedId = (species: string, namePt: string | null) =>
      breeds.find(
        (b) =>
          b.species === species && b.namePt === (namePt ?? 'Sem raça definida'),
      )?.id ?? null;

    const passwordHash = await passwords.hash(SEED_PASSWORD);
    let animalsCreated = 0;

    for (const u of SEED_USERS) {
      const user = await prisma.user.upsert({
        where: { email: u.email },
        create: {
          email: u.email,
          passwordHash,
          displayName: u.displayName,
          phone: u.phone,
          role: u.role ?? 'USER',
        },
        update: {
          displayName: u.displayName,
          phone: u.phone,
          role: u.role ?? 'USER',
        },
      });

      for (const [i, a] of u.animals.entries()) {
        const exists = await prisma.animal.findFirst({
          where: { ownerId: user.id, name: a.name },
          select: { id: true },
        });
        if (exists) continue;

        const photoIds = await createPhotos(user.id, a, i);
        await prisma.animal.create({
          data: {
            ownerId: user.id,
            name: a.name,
            species: a.species,
            breedId: breedId(a.species, a.breed),
            sex: a.sex,
            size: a.size,
            colors: a.colors,
            birthDate: a.birthDate ? new Date(a.birthDate) : null,
            birthPrecision: a.birthPrecision ?? null,
            distinctiveMarks: a.distinctiveMarks ?? null,
            neutered: a.neutered ?? null,
            microchip: a.microchip ?? null,
            publicSlug: `${slugify(a.name)}-${Math.random().toString(36).slice(2, 8)}`,
            qrToken: Array.from(
              { length: 20 },
              () =>
                'abcdefghijklmnopqrstuvwxyz234567'[
                  Math.floor(Math.random() * 32)
                ],
            ).join(''),
            photos: {
              create: photoIds.map((photoId, position) => ({
                photoId,
                position,
              })),
            },
          },
        });
        animalsCreated++;
      }
    }

    console.log(
      `seed: ${SEED_USERS.length} users (password "${SEED_PASSWORD}"), ${animalsCreated} new animals`,
    );
  } finally {
    await app.close();
  }

  async function createPhotos(
    ownerId: string,
    a: SeedAnimal,
    index: number,
  ): Promise<string[]> {
    const ids: string[] = [];
    for (let n = 0; n < a.photos; n++) {
      const jpeg = await pawImage(a.palette, index * 10 + n + a.name.length);
      const photo = await prisma.photo.create({
        data: { ownerId, contentType: 'image/jpeg' },
      });
      await media.storeProcessed(photo.id, null, await processImage(jpeg));
      ids.push(photo.id);
    }
    return ids;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
