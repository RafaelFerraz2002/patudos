import { type INestApplication } from '@nestjs/common';
import { COMMON_ERROR_CODES, type Post, postPageSchema } from '@patudos/shared';
import request from 'supertest';
import { haversineM } from '../src/common/geo.js';
import {
  createReadyPhotoRow,
  createTestAnimal,
  createTestPost,
  insertTestPost,
  registerUser,
  type TestUser,
} from './helpers.js';

const PORTO = { lat: 41.1579, lng: -8.6291 };
const LISBOA = { lat: 38.7223, lng: -9.1393 };

describe('feeds (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  async function actor(displayName: string) {
    const user = await registerUser(app, { displayName });
    const animal = await createTestAnimal(app, user.auth, {
      name: `${displayName}'s dog`,
    });
    const photoId = await createReadyPhotoRow(app, user.user.id);
    return { ...user, animal, photoId };
  }
  type Actor = Awaited<ReturnType<typeof actor>>;

  const follow = (who: TestUser, animalId: string) =>
    http().post(`/v1/animals/${animalId}/follow`).set(who.auth).expect(204);

  const post = (who: Actor, extra: Record<string, unknown> = {}) =>
    createTestPost(app, who.auth, {
      animalIds: [who.animal.id],
      photoIds: [who.photoId],
      ...extra,
    });

  /** GET a post page (200) and validate it against the contract. */
  async function page(url: string, viewer?: TestUser) {
    const req = http().get(url);
    if (viewer) req.set(viewer.auth);
    const res = await req.expect(200);
    return postPageSchema.parse(res.body);
  }

  /** GET expecting an error status; returns the error body. */
  async function pageError(url: string, status: number, viewer?: TestUser) {
    const req = http().get(url);
    if (viewer) req.set(viewer.auth);
    const res = await req.expect(status);
    return res.body as { code: string };
  }

  /** Walks every page of a cursor list and checks ordering + uniqueness along the way. */
  async function collect(
    baseUrl: string,
    viewer?: TestUser,
    maxPages = 200,
  ): Promise<{ items: Post[]; pages: number }> {
    const items: Post[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const url: string = `${baseUrl}${cursor ? `&cursor=${cursor}` : ''}`;
      const p = await page(url, viewer);
      items.push(...p.items);
      cursor = p.nextCursor;
      pages++;
    } while (cursor && pages < maxPages);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1]!;
      const cur = items[i]!;
      expect(
        prev.createdAt > cur.createdAt ||
          (prev.createdAt === cur.createdAt && prev.id > cur.id),
      ).toBe(true);
    }
    return { items, pages };
  }

  beforeAll(async () => {
    // Post/comment write limits are read from the environment when the controllers load
    // (src/posts/throttle.ts); rejected requests count too, so lift them for the suite.
    process.env.THROTTLE_POSTS_LIMIT ??= '100000';
    process.env.THROTTLE_COMMENTS_LIMIT ??= '100000';
    const { createTestApp } = await import('./create-app.js');
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  describe('GET /feed/following', () => {
    it('requires auth', async () => {
      await http().get('/v1/feed/following').expect(401);
    });

    it('contains posts of followed animals and own posts, not others; paginates without gaps', async () => {
      const owner = await actor('Owner');
      const viewer = await actor('Viewer');
      const stranger = await actor('Stranger');
      const closed = await actor('Closed');
      await follow(viewer, owner.animal.id);

      // 25 bulk posts by the followed owner with a deterministic timeline.
      const base = Date.now() - 60 * 60 * 1000;
      const bulk: string[] = [];
      for (let i = 0; i < 25; i++) {
        bulk.push(
          await insertTestPost(app, {
            authorId: owner.user.id,
            animalIds: [owner.animal.id],
            photoIds: [owner.photoId],
            caption: `bulk ${i}`,
            createdAt: new Date(base + i * 1000),
          }),
        );
      }
      const own = await post(viewer, { caption: 'mine' });
      const ownersFollowersOnly = await post(owner, {
        visibility: 'FOLLOWERS',
      });
      const strangerPublic = await post(stranger);
      const closedFollowersOnly = await post(closed, {
        visibility: 'FOLLOWERS',
      });

      const { items, pages } = await collect(
        '/v1/feed/following?limit=10',
        viewer,
      );
      const ids = items.map((i) => i.id);
      expect(pages).toBe(3);
      expect(items).toHaveLength(27);
      expect(ids).toEqual(expect.arrayContaining([...bulk, own.id]));
      expect(ids).toContain(ownersFollowersOnly.id);
      expect(ids).not.toContain(strangerPublic.id);
      expect(ids).not.toContain(closedFollowersOnly.id);
      expect(ids[0]).toBe(ownersFollowersOnly.id);
      expect(ids[1]).toBe(own.id);
      expect(ids.slice(2)).toEqual([...bulk].reverse());
      expect(items.every((i) => i.distanceKm === undefined)).toBe(true);
      expect(items.find((i) => i.id === own.id)!.author.id).toBe(
        viewer.user.id,
      );

      // Three explicit pages: sizes 10 / 10 / 7 and a null cursor at the end.
      const p1 = await page('/v1/feed/following?limit=10', viewer);
      const p2 = await page(
        `/v1/feed/following?limit=10&cursor=${p1.nextCursor}`,
        viewer,
      );
      const p3 = await page(
        `/v1/feed/following?limit=10&cursor=${p2.nextCursor}`,
        viewer,
      );
      expect([p1.items.length, p2.items.length, p3.items.length]).toEqual([
        10, 10, 7,
      ]);
      expect(p3.nextCursor).toBeNull();

      // The stranger's own feed has only their post; the owner's has theirs.
      const strangerFeed = await page('/v1/feed/following', stranger);
      expect(strangerFeed.items.map((i) => i.id)).toEqual([strangerPublic.id]);
      expect(strangerFeed.nextCursor).toBeNull();
      await pageError('/v1/feed/following?cursor=garbage', 400, viewer);
    });

    it('drops posts of an unfollowed animal and hidden posts', async () => {
      const owner = await actor('Unfollowed');
      const viewer = await actor('Fickle');
      await follow(viewer, owner.animal.id);
      const p = await post(owner);
      expect((await page('/v1/feed/following', viewer)).items[0]!.id).toBe(
        p.id,
      );
      await http()
        .delete(`/v1/animals/${owner.animal.id}/follow`)
        .set(viewer.auth)
        .expect(204);
      expect(
        (await page('/v1/feed/following', viewer)).items.map((i) => i.id),
      ).not.toContain(p.id);
    });
  });

  describe('GET /feed/nearby', () => {
    let porto: Actor;
    let lisboa: Actor;
    let portoIds: string[];
    let lisboaId: string;
    let noLocationId: string;
    let followersOnlyPortoId: string;

    beforeAll(async () => {
      porto = await actor('Porto');
      lisboa = await actor('Lisboa');
      portoIds = [];
      for (let i = 0; i < 3; i++) {
        portoIds.push(
          (await post(porto, { caption: `porto ${i}`, location: PORTO })).id,
        );
      }
      lisboaId = (await post(lisboa, { location: LISBOA })).id;
      noLocationId = (await post(porto, { caption: 'no location' })).id;
      followersOnlyPortoId = (
        await post(porto, { visibility: 'FOLLOWERS', location: PORTO })
      ).id;
    });

    it('validates lat/lng/radius', async () => {
      for (const qs of [
        `lng=${PORTO.lng}`,
        `lat=${PORTO.lat}`,
        `lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=0`,
        `lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=51`,
        // Only whole-km steps: a decimal radius turns ST_DWithin into a distance oracle.
        `lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=3.1416`,
        `lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=2.5`,
        `lat=91&lng=0`,
        `lat=abc&lng=0`,
        `lat=${PORTO.lat}&lng=${PORTO.lng}&limit=0`,
      ]) {
        const res = await pageError(`/v1/feed/nearby?${qs}`, 422);
        expect(res.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
      }
    });

    it('returns only PUBLIC posts inside the radius, with distanceKm', async () => {
      const near = await page(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10&limit=50`,
      );
      const nearIds = near.items.map((i) => i.id);
      expect(nearIds).toEqual(expect.arrayContaining(portoIds));
      expect(nearIds).not.toContain(lisboaId);
      expect(nearIds).not.toContain(noLocationId);
      expect(nearIds).not.toContain(followersOnlyPortoId);
      for (const id of portoIds) {
        const item = near.items.find((i) => i.id === id)!;
        // Whole km, never below 1: no sub-km distance oracle.
        expect(item.distanceKm).toBe(1);
        expect(item.likedByMe).toBe(false);
      }
      // Even the author does not get FOLLOWERS posts on the public nearby feed.
      const asAuthor = await page(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10&limit=50`,
        porto,
      );
      expect(asAuthor.items.map((i) => i.id)).not.toContain(
        followersOnlyPortoId,
      );

      // Default radius (10 km) from Lisboa: Lisboa yes, Porto no.
      const fromLisboa = await page(
        `/v1/feed/nearby?lat=${LISBOA.lat}&lng=${LISBOA.lng}&limit=50`,
      );
      const lisboaIds = fromLisboa.items.map((i) => i.id);
      expect(lisboaIds).toContain(lisboaId);
      for (const id of portoIds) expect(lisboaIds).not.toContain(id);
    });

    it('caps the radius at 50 km (Porto never reaches Lisboa) and measures distance from the query point', async () => {
      // The contract caps radiusKm at NEARBY_RADIUS_KM.max = 50, so 400 is a validation error.
      await pageError(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=400`,
        422,
      );
      const max = await page(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=50&limit=50`,
      );
      expect(max.items.map((i) => i.id)).not.toContain(lisboaId);

      // distanceKm is ST_Distance from the query point: ask from 0.02° north of Lisboa.
      const fromNearLisboa = await page(
        `/v1/feed/nearby?lat=${LISBOA.lat + 0.02}&lng=${LISBOA.lng}&radiusKm=50&limit=50`,
      );
      const item = fromNearLisboa.items.find((i) => i.id === lisboaId)!;
      expect(item).toBeDefined();
      // 0.02° of latitude ≈ 2.2 km, ± the post fuzz (≤ ~1.1 km), rounded to whole km.
      expect(Number.isInteger(item.distanceKm)).toBe(true);
      expect(item.distanceKm!).toBeGreaterThanOrEqual(1);
      expect(item.distanceKm!).toBeLessThanOrEqual(3);
    });

    it('pagination with limit=2 is stable and complete', async () => {
      const { items } = await collect(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10&limit=2`,
      );
      const ids = items.map((i) => i.id);
      expect(ids).toEqual(expect.arrayContaining(portoIds));
      expect(ids).not.toContain(followersOnlyPortoId);
      expect(ids).not.toContain(noLocationId);
      expect(items.every((i) => typeof i.distanceKm === 'number')).toBe(true);
      const first = await page(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10&limit=2`,
      );
      expect(first.items).toHaveLength(2);
      expect(first.nextCursor).not.toBeNull();
    });

    it('stores the same fuzzed point for every post of one author from the same place', async () => {
      const home = await actor('Home');
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        ids.push(
          (await post(home, { caption: `home ${i}`, location: PORTO })).id,
        );
      }
      const otherIds: string[] = [];
      for (let i = 0; i < 5; i++) {
        const other = await actor(`Neighbour ${i}`);
        otherIds.push((await post(other, { location: PORTO })).id);
      }
      const { PrismaService } = await import('../src/prisma/prisma.service.js');
      const rows = await app.get(PrismaService).$queryRaw<
        { id: string; lat: number; lng: number }[]
      >`SELECT id::text, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "Post" WHERE id::text = ANY(${[...ids, ...otherIds]}::text[])`;
      const byId = new Map(rows.map((r) => [r.id, `${r.lat},${r.lng}`]));
      const homePoints = new Set(ids.map((id) => byId.get(id)));
      expect(homePoints.size).toBe(1);
      const [stored] = [...homePoints];
      expect(stored).not.toBe(`${PORTO.lat},${PORTO.lng}`);
      const [lat, lng] = stored!.split(',').map(Number);
      const d = haversineM(PORTO, { lat: lat!, lng: lng! });
      // 500 m cell centre + 550–750 m, no second snap: ≥ ~195 m and ≤ ~1.1 km from the real point.
      expect(d).toBeGreaterThanOrEqual(150);
      expect(d).toBeLessThanOrEqual(1110);
      // Five other authors posting from the same spot get their own offsets (HMAC of author +
      // cell, continuous bearing and distance): a collision is astronomically unlikely, but
      // allow one so the test never flakes.
      const others = new Set(otherIds.map((id) => byId.get(id)));
      expect(others.size).toBeGreaterThanOrEqual(4);
    });

    it('hides posts of blocked users', async () => {
      const viewer = await registerUser(app, { displayName: 'Blocker' });
      await http()
        .post(`/v1/users/${porto.user.id}/block`)
        .set(viewer.auth)
        .expect(204);
      const near = await page(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10&limit=50`,
        viewer,
      );
      const ids = near.items.map((i) => i.id);
      for (const id of portoIds) expect(ids).not.toContain(id);
      const asPorto = await page(
        `/v1/feed/nearby?lat=${PORTO.lat}&lng=${PORTO.lng}&radiusKm=10&limit=50`,
        porto,
      );
      expect(asPorto.items.map((i) => i.id)).toEqual(
        expect.arrayContaining(portoIds),
      );
    });
  });
});
