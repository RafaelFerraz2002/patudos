/**
 * Development seed: users, animals and generated placeholder photos across Porto, Lisboa and
 * Amarante. Idempotent — re-running updates users and skips animals that already exist.
 * Needs the API environment (apps/api/.env) with a reachable database and object store.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import {
  addDaysIso,
  healthEntryIssues,
  healthSeriesKey,
  lisbonTodayIso,
  type NotificationType,
} from '@patudos/shared';
import sharp from 'sharp';
import { AlertsService } from '../src/alerts/alerts.service.js';
import { SightingsService } from '../src/alerts/sightings.service.js';
import { AppModule } from '../src/app.module.js';
import { PasswordService } from '../src/auth/password.service.js';
import { ConversationsService } from '../src/chat/conversations.service.js';
import { MessagesService } from '../src/chat/messages.service.js';
import { FoundService } from '../src/found/found.service.js';
import { processImage } from '../src/media/image-processor.js';
import { MediaService } from '../src/media/media.service.js';
import { AlertZoneService } from '../src/notifications/alert-zone.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { OrganizationsGeoRepository } from '../src/organizations/organizations.geo.repository.js';
import { PlacesGeoRepository } from '../src/places/places.geo.repository.js';
import { PostsService } from '../src/posts/posts.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { QrService } from '../src/qr/qr.service.js';
import { BREEDS } from './data/breeds.js';
import { SEED_HEALTH } from './data/seed-health.js';
import {
  SEED_ALERTS,
  SEED_CONVERSATIONS,
  SEED_FOUND,
  SEED_SIGHTINGS,
  SEED_ZONES,
} from './data/seed-lost-found.js';
import {
  SEED_ORG_FOUND,
  SEED_ORG_VERIFIER,
  SEED_ORGANIZATIONS,
} from './data/seed-organizations.js';
import { SEED_PLACES } from './data/seed-places.js';
import { SEED_QR_SCANS } from './data/seed-qr.js';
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
  const postsService = app.get(PostsService);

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

    const lostFound = await seedLostFound();
    console.log(
      `seed: ${lostFound.zones} alert zones, ${lostFound.alerts} new alerts, ${lostFound.sightings} new sightings, ${lostFound.found} new found reports, ${lostFound.matches} matches, ${lostFound.conversations} conversations, ${lostFound.messages} new messages`,
    );

    const qrScans = await seedQr();
    console.log(`seed: ${qrScans} new QR scans`);

    const health = await seedHealth();
    console.log(
      `seed: ${health} health booklet entries (dates relative to ${lisbonTodayIso(new Date())})`,
    );

    const orgs = await seedOrganizations(passwordHash);
    console.log(
      `seed: ${orgs.organizations} organizations (password "${SEED_PASSWORD}"), ${orgs.found} new found reports by them`,
    );

    const places = await seedPlaces();
    console.log(`seed: ${places} fictional places (vets, shelters, kennels)`);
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
        // Same fuzz as the API (PostsService.storedLocation): never the exact point.
        const { lat, lng } = postsService.storedLocation(authorId, p.at);
        await prisma.$executeRaw`UPDATE "Post" SET location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography WHERE id = ${post.id}::uuid`;
      }
      posts++;
    }

    // Counters are derived; recompute them so re-runs stay consistent.
    await prisma.$executeRaw`UPDATE "Animal" a SET "followersCount" = (SELECT count(*) FROM "Follow" f WHERE f."animalId" = a.id)`;
    await prisma.$executeRaw`UPDATE "Animal" a SET "postsCount" = (SELECT count(*) FROM "PostAnimal" pa JOIN "Post" p ON p.id = pa."postId" WHERE pa."animalId" = a.id AND p."hiddenAt" IS NULL)`;
    return { follows, posts };
  }

  /**
   * Phase 3 seed: alert zones, lost alerts (+ one already FOUND with a REUNION post),
   * sightings, found reports (matched against the alerts via MatchingService), a chat
   * conversation and a couple of top-up notifications for Ana. Idempotent by natural keys
   * (see prisma/data/seed-lost-found.ts): alerts by (animal, final status); sightings and
   * found reports by (reporter, note) rather than the recomputed "N hours ago" timestamp,
   * which would drift between two runs and defeat an exact-timestamp key; conversations by
   * context (DB unique constraint); messages by (conversation, sender, body).
   */
  async function seedLostFound() {
    const alertsService = app.get(AlertsService);
    const sightingsService = app.get(SightingsService);
    // Matching runs synchronously inside FoundService.create (awaited below), so found
    // reports created after their matching alerts are guaranteed a Match row without a
    // separate MatchingService call.
    const foundService = app.get(FoundService);
    const conversationsService = app.get(ConversationsService);
    const messagesService = app.get(MessagesService);
    const alertZoneService = app.get(AlertZoneService);
    const notificationsService = app.get(NotificationsService);

    const users = await prisma.user.findMany({
      select: { id: true, email: true },
    });
    const userId = (email: string) => {
      const u = users.find((x) => x.email === email);
      if (!u) throw new Error(`seed: unknown user ${email}`);
      return u.id;
    };
    const animals = await prisma.animal.findMany({
      select: { id: true, name: true, ownerId: true },
    });
    const animalOf = (ownerEmail: string, name: string) => {
      const a = animals.find(
        (x) => x.ownerId === userId(ownerEmail) && x.name === name,
      );
      if (!a) throw new Error(`seed: unknown animal ${name} of ${ownerEmail}`);
      return a;
    };

    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
    const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
    const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

    // ---------- alert zones ----------
    for (const z of SEED_ZONES) {
      await alertZoneService.put(userId(z.email), {
        location: { lat: z.lat, lng: z.lng },
        radiusM: z.radiusM,
        enabled: z.enabled,
      });
    }

    // ---------- lost alerts ----------
    let alertsCreated = 0;
    const alertIdOf = new Map<string, string>(); // `${ownerEmail}:${animalName}` -> alert id

    for (const a of SEED_ALERTS) {
      const animal = animalOf(a.ownerEmail, a.animalName);
      const key = `${a.ownerEmail}:${a.animalName}`;
      const finalStatus = a.foundDaysAgo !== undefined ? 'FOUND' : 'ACTIVE';
      const existing = await prisma.lostAlert.findFirst({
        where: { animalId: animal.id, status: finalStatus },
        select: { id: true },
      });
      if (existing) {
        alertIdOf.set(key, existing.id);
        continue;
      }

      const lastSeenAt = hoursAgo(a.lastSeenHoursAgo);
      const { alert } = await alertsService.create(
        userId(a.ownerEmail),
        {
          animalId: animal.id,
          lastSeenAt: lastSeenAt.toISOString(),
          lastSeenLocation: a.lastSeenLocation,
          description: a.description,
          rewardCents: a.rewardCents,
        },
        null,
      );

      let resolvedAt: Date | undefined;
      if (a.foundDaysAgo !== undefined) {
        await alertsService.markFound(userId(a.ownerEmail), alert.id, {
          createPost: true,
          caption: a.reunionCaption ?? '',
        });
        resolvedAt = daysAgo(a.foundDaysAgo);
        await prisma.post.updateMany({
          where: { alertId: alert.id },
          data: { createdAt: resolvedAt },
        });
      }
      await prisma.lostAlert.update({
        where: { id: alert.id },
        data: { createdAt: lastSeenAt, ...(resolvedAt ? { resolvedAt } : {}) },
      });

      alertIdOf.set(key, alert.id);
      alertsCreated++;
    }

    // ---------- sightings ----------
    let sightingsCreated = 0;
    for (const s of SEED_SIGHTINGS) {
      const alertId = alertIdOf.get(`${s.ownerEmail}:${s.animalName}`);
      if (!alertId) throw new Error(`seed: no alert for ${s.animalName}`);
      const reporterId = s.reporterEmail ? userId(s.reporterEmail) : null;
      const existing = await prisma.sighting.findFirst({
        where: { alertId, reporterId, note: s.note },
        select: { id: true },
      });
      if (existing) continue;

      const seenAt = hoursAgo(s.hoursAgo);
      const { sighting } = await sightingsService.create(
        alertId,
        reporterId,
        { seenAt: seenAt.toISOString(), location: s.location, note: s.note },
        { kind: 'SEEN', ipHash: reporterId ? null : 'seed-anonymous-ip-hash' },
      );
      await prisma.sighting.update({
        where: { id: sighting.id },
        data: { createdAt: seenAt },
      });
      sightingsCreated++;
    }

    // ---------- found reports (matching runs synchronously inside FoundService.create) ----------
    let foundCreated = 0;
    const foundIdOf = new Map<string, string>(); // reporterEmail -> found report id
    for (const f of SEED_FOUND) {
      const reporterId = userId(f.reporterEmail);
      const existing = await prisma.foundReport.findFirst({
        where: { reporterId, note: f.note },
        select: { id: true },
      });
      if (existing) {
        foundIdOf.set(f.reporterEmail, existing.id);
        continue;
      }

      const foundAt = hoursAgo(f.hoursAgo);
      const { report } = await foundService.create(
        reporterId,
        {
          species: f.species,
          size: f.size,
          colors: f.colors,
          sex: f.sex,
          custody: f.custody,
          note: f.note,
          location: f.location,
          foundAt: foundAt.toISOString(),
          photoIds: [],
        },
        null,
      );
      await prisma.foundReport.update({
        where: { id: report.id },
        data: { createdAt: foundAt },
      });
      foundIdOf.set(f.reporterEmail, report.id);
      foundCreated++;
    }
    const matches = await prisma.match.count({
      where: { foundReportId: { in: [...foundIdOf.values()] } },
    });

    // ---------- chat ----------
    let conversationsCreated = 0;
    let messagesCreated = 0;
    for (const c of SEED_CONVERSATIONS) {
      const alertId = alertIdOf.get(`${c.ownerEmail}:${c.animalName}`);
      if (!alertId) throw new Error(`seed: no alert for ${c.animalName}`);
      const { conversation, created } = await conversationsService.start(
        userId(c.starterEmail),
        { contextType: 'ALERT', contextId: alertId },
      );
      if (created) conversationsCreated++;

      for (const m of c.messages) {
        const senderId = userId(m.by);
        const existing = await prisma.message.findFirst({
          where: { conversationId: conversation.id, senderId, body: m.body },
          select: { id: true },
        });
        if (existing) continue;

        const message = await messagesService.send(
          senderId,
          conversation.id,
          m.body,
        );
        const sentAt = minutesAgo(m.minutesAgo);
        await prisma.message.update({
          where: { id: message.id },
          data: { createdAt: sentAt },
        });
        await prisma.conversation.update({
          where: { id: conversation.id },
          data: { lastMessageAt: sentAt },
        });
        messagesCreated++;
      }
    }

    // ---------- notifications for Ana ----------
    // SIGHTING and MATCH notifications are already created by the services above via
    // afterResponse (fire-and-forget, no devices registered so no real push is attempted);
    // give them a moment, then only top up if that natural flow left Ana under 2.
    await settleAfterResponse();
    const anaId = userId('ana.silva@patudos.dev');
    let anaNotifications = await prisma.notification.count({
      where: { userId: anaId },
    });
    const bolinhasAlertId = alertIdOf.get('ana.silva@patudos.dev:Bolinhas');
    const bolinhasSighting = await prisma.sighting.findFirst({
      where: { alertId: bolinhasAlertId },
      select: { id: true },
    });
    const miguelFoundId = foundIdOf.get('miguel.santos@patudos.dev');
    const topUps: {
      type: NotificationType;
      payload: Record<string, unknown>;
    }[] = [
      {
        type: 'SIGHTING',
        payload: {
          alertId: bolinhasAlertId,
          sightingId: bolinhasSighting?.id ?? null,
          animalName: 'Bolinhas',
        },
      },
      {
        type: 'MATCH',
        payload: {
          alertId: bolinhasAlertId,
          foundReportId: miguelFoundId,
          score: 90,
          animalName: 'Bolinhas',
        },
      },
    ];
    for (const t of topUps) {
      if (anaNotifications >= 2) break;
      await notificationsService.notifyUser(anaId, t.type, t.payload);
      anaNotifications++;
    }

    return {
      zones: SEED_ZONES.length,
      alerts: alertsCreated,
      sightings: sightingsCreated,
      found: foundCreated,
      matches,
      conversations: conversationsCreated,
      messages: messagesCreated,
    };
  }

  /**
   * Phase 4 seed: "Encontrei este animal" scans of Bolinhas's collar QR, sent through the
   * same `QrService.found` the public controller calls — so each scan produces its HAVE_IT
   * sighting and `QR_SCAN` notification via the real logic (see prisma/data/seed-qr.ts).
   * `found()` itself has no idempotency (anonymous finds never do), so the natural key is
   * checked here: animal + scanner-or-anonymous + message.
   */
  /**
   * Health booklet entries with fixed ids: every run rewrites their dates from Lisbon's today and
   * clears the reminder marks (data/seed-health.ts). Rules checked with healthEntryIssues.
   */
  async function seedHealth() {
    const today = lisbonTodayIso(new Date());
    const day = (offset: number) =>
      new Date(`${addDaysIso(today, offset)}T00:00:00.000Z`);
    for (const e of SEED_HEALTH) {
      const animal = await prisma.animal.findFirst({
        where: { owner: { email: e.ownerEmail }, name: e.animalName },
        select: { id: true },
      });
      if (!animal) throw new Error(`seed: unknown animal ${e.animalName}`);
      const issues = healthEntryIssues(
        {
          type: e.type,
          date: addDaysIso(today, e.dateOffset),
          title: e.title,
          weightKg: e.weightKg ?? null,
          nextDueAt:
            e.nextDueOffset === null
              ? null
              : addDaysIso(today, e.nextDueOffset),
        },
        today,
      );
      if (issues.length) {
        throw new Error(
          `seed: invalid health entry ${e.id}: ${JSON.stringify(issues)}`,
        );
      }
      const data = {
        animalId: animal.id,
        type: e.type,
        date: day(e.dateOffset),
        title: e.title,
        seriesKey: healthSeriesKey(e.type, e.title),
        weightKg: e.weightKg ?? null,
        nextDueAt: e.nextDueOffset === null ? null : day(e.nextDueOffset),
        earlyRemindedFor: null,
        dueRemindedFor: null,
      };
      await prisma.healthEntry.upsert({
        where: { id: e.id },
        create: { id: e.id, ...data },
        update: data,
      });
    }
    return SEED_HEALTH.length;
  }

  async function seedQr() {
    const qr = app.get(QrService);
    const users = await prisma.user.findMany({
      select: { id: true, email: true },
    });
    const userId = (email: string) => {
      const u = users.find((x) => x.email === email);
      if (!u) throw new Error(`seed: unknown user ${email}`);
      return u.id;
    };

    let created = 0;
    for (const s of SEED_QR_SCANS) {
      const animal = await prisma.animal.findFirst({
        where: { ownerId: userId(s.ownerEmail), name: s.animalName },
        select: { id: true, qrToken: true },
      });
      if (!animal) throw new Error(`seed: unknown animal ${s.animalName}`);
      const scannerId = s.scannerEmail ? userId(s.scannerEmail) : null;

      const exists = await prisma.qrScan.findFirst({
        where: { animalId: animal.id, scannerId, message: s.message },
        select: { id: true },
      });
      if (exists) continue;

      await qr.found(
        animal.qrToken,
        {
          message: s.message,
          contactPhone: s.contactPhone ?? null,
          location: s.location ?? null,
        },
        scannerId,
        s.ip,
      );
      created++;
    }
    // Each find schedules its QR_SCAN notification via afterResponse; let it land before
    // main() closes the app (and the Prisma connection) under it.
    if (created > 0) await settleAfterResponse();
    return created;
  }

  /**
   * Fictional places (negative osmId) for the found-animal guidance — never OSM data, which
   * only the manual import (places/import) writes. Idempotent: an upsert by (osmType, osmId).
   */
  async function seedPlaces() {
    const geo = app.get(PlacesGeoRepository);
    await prisma.$transaction((tx) =>
      geo.upsertOsm(tx, SEED_PLACES, new Date()),
    );
    return SEED_PLACES.length;
  }

  /**
   * Organization accounts (spec §10): upserted by email and slug, so re-running keeps the
   * fixed slugs and resets the review state; found reports are skipped by (reporter, note).
   * Runs after the lost & found seed so the association's dog matches the Bolinhas alert.
   */
  async function seedOrganizations(passwordHash: string) {
    const geo = app.get(OrganizationsGeoRepository);
    const foundService = app.get(FoundService);
    const verifier = await prisma.user.findUniqueOrThrow({
      where: { email: SEED_ORG_VERIFIER },
      select: { id: true },
    });
    const orgUserIds = new Map<string, string>();

    for (const o of SEED_ORGANIZATIONS) {
      const user = await prisma.user.upsert({
        where: { email: o.email },
        create: {
          email: o.email,
          passwordHash,
          displayName: o.displayName,
          accountType: 'ORGANIZATION',
        },
        update: { displayName: o.displayName, accountType: 'ORGANIZATION' },
      });
      orgUserIds.set(o.email, user.id);
      const verified = o.status === 'VERIFIED';
      const data = {
        kind: o.kind,
        name: o.name,
        description: o.description,
        addressText: o.addressText,
        phone: o.phone.replace(/\s+/g, ''),
        website: o.website,
        contactEmail: o.contactEmail,
        openingHours: o.openingHours,
        nif: o.nif,
        verificationStatus: o.status,
        rejectionReason: null,
        verifiedAt: verified ? new Date() : null,
        verifiedById: verified ? verifier.id : null,
        // Older than the seeded found reports (backdated below): heldAt only counts reports
        // filed since the organization was requested (decision 97).
        createdAt: new Date(Date.now() - 30 * 86_400_000),
      };
      await prisma.$transaction(async (tx) => {
        const org = await tx.organization.upsert({
          where: { userId: user.id },
          create: { userId: user.id, publicSlug: o.publicSlug, ...data },
          update: { publicSlug: o.publicSlug, ...data },
          select: { id: true },
        });
        await geo.setLocation(tx, org.id, o.location);
      });
    }

    let foundCreated = 0;
    for (const f of SEED_ORG_FOUND) {
      const reporterId = orgUserIds.get(f.orgEmail);
      if (!reporterId)
        throw new Error(`seed: unknown organization ${f.orgEmail}`);
      const existing = await prisma.foundReport.findFirst({
        where: { reporterId, note: f.note },
        select: { id: true },
      });
      if (existing) continue;
      const foundAt = new Date(Date.now() - f.hoursAgo * 3_600_000);
      const { report } = await foundService.create(
        reporterId,
        {
          species: f.species,
          size: f.size,
          colors: f.colors,
          sex: f.sex,
          custody: f.custody,
          note: f.note,
          location: f.location,
          foundAt: foundAt.toISOString(),
          photoIds: [],
        },
        null,
      );
      await prisma.foundReport.update({
        where: { id: report.id },
        data: { createdAt: foundAt },
      });
      foundCreated++;
    }
    return { organizations: SEED_ORGANIZATIONS.length, found: foundCreated };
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

/**
 * afterResponse jobs (notifications, push, matching) run fire-and-forget on the next
 * macrotask; outside NODE_ENV=test they aren't tracked, so give them a moment.
 */
function settleAfterResponse(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 500));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
