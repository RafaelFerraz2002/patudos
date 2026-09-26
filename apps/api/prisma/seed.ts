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
import { SEED_FOLLOWS, SEED_POSTS } from './data/seed-social.js';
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

    const social = await seedSocial();
    console.log(
      `seed: ${SEED_USERS.length} users (password "${SEED_PASSWORD}"), ${animalsCreated} new animals, ${social.follows} follows, ${social.posts} new posts`,
    );
  } finally {
    await app.close();
  }

  /** Follows, posts (with fuzzed city locations), likes and comments. Idempotent per post caption. */
  async function seedSocial() {
    const users = await prisma.user.findMany({
      select: { id: true, email: true },
    });
    const userId = (email: string) => {
      const u = users.find((x) => x.email === email);
      if (!u) throw new Error(`seed: unknown user ${email}`);
      return u.id;
    };
    const animals = await prisma.animal.findMany({
      select: {
        id: true,
        name: true,
        ownerId: true,
        photos: { orderBy: { position: 'asc' }, select: { photoId: true } },
      },
    });
    const animalOf = (ownerEmail: string, name: string) => {
      const a = animals.find(
        (x) => x.ownerId === userId(ownerEmail) && x.name === name,
      );
      if (!a) throw new Error(`seed: unknown animal ${name} of ${ownerEmail}`);
      return a;
    };

    let follows = 0;
    for (const f of SEED_FOLLOWS) {
      const created = await prisma.follow.createMany({
        data: [
          {
            userId: userId(f.follower),
            animalId: animalOf(f.owner, f.animal).id,
          },
        ],
        skipDuplicates: true,
      });
      follows += created.count;
    }

    let posts = 0;
    for (const p of SEED_POSTS) {
      const authorId = userId(p.author);
      const exists = await prisma.post.findFirst({
        where: { authorId, caption: p.caption },
        select: { id: true },
      });
      if (exists) continue;
      const tagged = p.animals.map((name) => animalOf(p.author, name));
      const photoIds = tagged
        .flatMap((a) => a.photos.map((ph) => ph.photoId))
        .slice(0, 4);
      const createdAt = new Date(Date.now() - p.ago * 3_600_000);
      const post = await prisma.post.create({
        data: {
          authorId,
          caption: p.caption,
          visibility: p.visibility ?? 'PUBLIC',
          createdAt,
          animals: { create: tagged.map((a) => ({ animalId: a.id })) },
          photos: {
            create: photoIds.map((photoId, position) => ({
              photoId,
              position,
            })),
          },
          likes: {
            create: p.likes.map((email) => ({ userId: userId(email) })),
          },
          comments: {
            create: p.comments.map((c, i) => ({
              authorId: userId(c.by),
              body: c.body,
              createdAt: new Date(createdAt.getTime() + (i + 1) * 600_000),
            })),
          },
          likesCount: p.likes.length,
          commentsCount: p.comments.length,
        },
      });
      if (p.at) {
        // Same rule as the API: only an approximate point (~300 m) is ever stored.
        const angle = Math.random() * 2 * Math.PI;
        const meters = 100 + Math.random() * 200;
        const lat = p.at.lat + (meters * Math.cos(angle)) / 111_320;
        const lng =
          p.at.lng +
          (meters * Math.sin(angle)) /
            (111_320 * Math.cos((p.at.lat * Math.PI) / 180));
        await prisma.$executeRaw`UPDATE "Post" SET location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography WHERE id = ${post.id}::uuid`;
      }
      posts++;
    }

    // Counters are derived; recompute them so re-runs stay consistent.
    await prisma.$executeRaw`UPDATE "Animal" a SET "followersCount" = (SELECT count(*) FROM "Follow" f WHERE f."animalId" = a.id)`;
    await prisma.$executeRaw`UPDATE "Animal" a SET "postsCount" = (SELECT count(*) FROM "PostAnimal" pa JOIN "Post" p ON p.id = pa."postId" WHERE pa."animalId" = a.id AND p."hiddenAt" IS NULL)`;
    return { follows, posts };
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
