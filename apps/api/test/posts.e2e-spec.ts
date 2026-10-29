import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import {
  ANIMAL_ERROR_CODES,
  COMMON_ERROR_CODES,
  MEDIA_ERROR_CODES,
  commentPageSchema,
  commentSchema,
  postPageSchema,
  postSchema,
  publicAnimalSchema,
  SOCIAL_ERROR_CODES,
} from '@patudos/shared';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  createReadyPhotoRow,
  createTestAnimal,
  createTestPost,
  registerUser,
  type TestUser,
  uploadTestPhoto,
} from './helpers.js';

describe('posts, likes & comments (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  /** A user with one animal (that has a photo) and one READY photo of their own. */
  async function actor(displayName: string) {
    const user = await registerUser(app, { displayName });
    const animalPhoto = await createReadyPhotoRow(app, user.user.id);
    const animal = await createTestAnimal(app, user.auth, {
      name: `${displayName}'s dog`,
      photoIds: [animalPhoto],
    });
    const photoId = await createReadyPhotoRow(app, user.user.id);
    return { ...user, animal, photoId };
  }

  async function postsCount(animalId: string): Promise<number> {
    const res = await http().get(`/v1/animals/${animalId}`).expect(200);
    return publicAnimalSchema.parse(res.body).postsCount;
  }

  async function getPost(id: string, viewer?: TestUser, status = 200) {
    const req = http().get(`/v1/posts/${id}`);
    if (viewer) req.set(viewer.auth);
    const res = await req.expect(status);
    return status === 200 ? postSchema.parse(res.body) : res.body;
  }

  beforeAll(async () => {
    // Post/comment write limits are read from the environment when the controllers load
    // (src/posts/throttle.ts); rejected requests count too, so lift them for the suite.
    process.env.THROTTLE_POSTS_LIMIT ??= '100000';
    process.env.THROTTLE_COMMENTS_LIMIT ??= '100000';
    const { createTestApp } = await import('./create-app.js');
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('POST /posts', () => {
    it('creates a post with real uploads, keeps photo order and bumps postsCount', async () => {
      const a = await actor('Ana');
      const uploaded = await uploadTestPhoto(app, a.auth);
      const second = await createReadyPhotoRow(app, a.user.id);

      const res = await http()
        .post('/v1/posts')
        .set(a.auth)
        .send({
          caption: '  Passeio na Foz  ',
          animalIds: [a.animal.id, a.animal.id],
          photoIds: [uploaded.id, second, a.photoId],
          location: { lat: 41.1579, lng: -8.6291 },
        })
        .expect(201);
      const post = postSchema.parse(res.body);

      expect(post).toMatchObject({
        type: 'REGULAR',
        caption: 'Passeio na Foz',
        visibility: 'PUBLIC',
        likesCount: 0,
        commentsCount: 0,
        likedByMe: false,
      });
      expect(post.author.id).toBe(a.user.id);
      expect(post.animals.map((x) => x.id)).toEqual([a.animal.id]);
      expect(post.animals[0]).toMatchObject({
        name: a.animal.name,
        species: 'DOG',
        publicSlug: a.animal.publicSlug,
      });
      expect(post.animals[0]!.thumb).not.toBeNull();
      expect(post.animals[0]!.thumb!.url).toContain('thumb.webp');
      expect(post.photos.map((p) => p.id)).toEqual([
        uploaded.id,
        second,
        a.photoId,
      ]);
      expect(post.photos[0]!.medium.url).toBe(uploaded.medium.url);
      expect(post.distanceKm).toBeUndefined();
      expect(await postsCount(a.animal.id)).toBe(1);

      // The stored point is fuzzed (500 m cell + 550–750 m, ≥ ~195 m away); the exact one is never kept.
      const [row] = await prisma.$queryRaw<{ d: number }[]>`
        SELECT ST_Distance(location, ST_SetSRID(ST_MakePoint(-8.6291, 41.1579), 4326)::geography) AS d
        FROM "Post" WHERE id = ${post.id}::uuid`;
      expect(row!.d).toBeGreaterThanOrEqual(150);
      expect(row!.d).toBeLessThanOrEqual(1110);
    });

    it('validates the body (422 VALIDATION_ERROR)', async () => {
      const a = await actor('Val');
      const cases: Record<string, unknown>[] = [
        { animalIds: [], photoIds: [a.photoId] },
        { photoIds: [a.photoId] },
        { animalIds: [a.animal.id], photoIds: [] },
        {
          animalIds: [a.animal.id],
          photoIds: Array.from({ length: 11 }, () => randomUUID()),
        },
        {
          animalIds: Array.from({ length: 6 }, () => randomUUID()),
          photoIds: [a.photoId],
        },
        {
          animalIds: [a.animal.id],
          photoIds: [a.photoId],
          caption: 'x'.repeat(2001),
        },
        { animalIds: [a.animal.id], photoIds: [a.photoId], visibility: 'ALL' },
        {
          animalIds: [a.animal.id],
          photoIds: [a.photoId],
          location: { lat: 91, lng: 0 },
        },
        { animalIds: ['nope'], photoIds: [a.photoId] },
      ];
      for (const body of cases) {
        const res = await http()
          .post('/v1/posts')
          .set(a.auth)
          .send(body)
          .expect(422);
        expect(res.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
      }
      await http()
        .post('/v1/posts')
        .send({ animalIds: [a.animal.id], photoIds: [a.photoId] })
        .expect(401);
      expect(await postsCount(a.animal.id)).toBe(0);
    });

    it("refuses other people's animals and photos, and non-READY photos, with 404", async () => {
      const a = await actor('Owner');
      const b = await actor('Other');
      const foreignAnimal = await http()
        .post('/v1/posts')
        .set(a.auth)
        .send({ animalIds: [b.animal.id], photoIds: [a.photoId] })
        .expect(404);
      expect(foreignAnimal.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);
      const unknownAnimal = await http()
        .post('/v1/posts')
        .set(a.auth)
        .send({ animalIds: [randomUUID()], photoIds: [a.photoId] })
        .expect(404);
      expect(unknownAnimal.body.code).toBe(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND);
      const foreignPhoto = await http()
        .post('/v1/posts')
        .set(a.auth)
        .send({ animalIds: [a.animal.id], photoIds: [b.photoId] })
        .expect(404);
      expect(foreignPhoto.body.code).toBe(MEDIA_ERROR_CODES.PHOTO_NOT_FOUND);
      const pending = await prisma.photo.create({
        data: { ownerId: a.user.id, contentType: 'image/jpeg' },
      });
      const notReady = await http()
        .post('/v1/posts')
        .set(a.auth)
        .send({ animalIds: [a.animal.id], photoIds: [pending.id] })
        .expect(404);
      expect(notReady.body.code).toBe(MEDIA_ERROR_CODES.PHOTO_NOT_FOUND);
      expect(await postsCount(a.animal.id)).toBe(0);
    });
  });

  describe('GET /posts/:id and visibility', () => {
    it('serves PUBLIC posts to anyone and 404s unknown or malformed ids', async () => {
      const a = await actor('Pub');
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
      });
      const anon = await getPost(post.id);
      expect(anon.likedByMe).toBe(false);
      expect(anon.id).toBe(post.id);
      const unknown = await getPost(randomUUID(), undefined, 404);
      expect(unknown.code).toBe(SOCIAL_ERROR_CODES.POST_NOT_FOUND);
      await getPost('not-a-uuid', undefined, 404);
    });

    it('shows FOLLOWERS posts only to the author and followers of a tagged animal', async () => {
      const a = await actor('Author');
      const follower = await registerUser(app, { displayName: 'Follower' });
      const stranger = await registerUser(app, { displayName: 'Stranger' });
      await http()
        .post(`/v1/animals/${a.animal.id}/follow`)
        .set(follower.auth)
        .expect(204);
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
        visibility: 'FOLLOWERS',
      });
      await getPost(post.id, undefined, 404);
      await getPost(post.id, stranger, 404);
      expect((await getPost(post.id, a)).visibility).toBe('FOLLOWERS');
      expect((await getPost(post.id, follower)).id).toBe(post.id);

      // The animal grid applies the same rule.
      const grid = async (viewer?: TestUser) => {
        const req = http().get(`/v1/animals/${a.animal.id}/posts`);
        if (viewer) req.set(viewer.auth);
        return postPageSchema
          .parse((await req.expect(200)).body)
          .items.map((p) => p.id);
      };
      expect(await grid()).not.toContain(post.id);
      expect(await grid(stranger)).not.toContain(post.id);
      expect(await grid(follower)).toContain(post.id);
      expect(await grid(a)).toContain(post.id);
      await http().get(`/v1/animals/${randomUUID()}/posts`).expect(404);
    });

    it('hides moderated posts from everyone but the author', async () => {
      const a = await actor('Hidden');
      const other = await registerUser(app);
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
      });
      await prisma.post.update({
        where: { id: post.id },
        data: { hiddenAt: new Date() },
      });
      await getPost(post.id, undefined, 404);
      await getPost(post.id, other, 404);
      expect((await getPost(post.id, a)).id).toBe(post.id);
      const res = await http()
        .post(`/v1/posts/${post.id}/like`)
        .set(other.auth)
        .expect(404);
      expect(res.body.code).toBe(SOCIAL_ERROR_CODES.POST_NOT_FOUND);
    });
  });

  describe('PATCH / DELETE /posts/:id', () => {
    it('lets only the author edit and delete; deleting decrements postsCount', async () => {
      const a = await actor('Editor');
      const b = await registerUser(app, { displayName: 'Intruder' });
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
        caption: 'before',
      });
      expect(await postsCount(a.animal.id)).toBe(1);

      const intruder = await http()
        .patch(`/v1/posts/${post.id}`)
        .set(b.auth)
        .send({ caption: 'hacked' })
        .expect(404);
      expect(intruder.body.code).toBe(SOCIAL_ERROR_CODES.POST_NOT_FOUND);
      await http().delete(`/v1/posts/${post.id}`).set(b.auth).expect(404);
      await http()
        .patch(`/v1/posts/${post.id}`)
        .send({ caption: 'anon' })
        .expect(401);

      const updated = postSchema.parse(
        (
          await http()
            .patch(`/v1/posts/${post.id}`)
            .set(a.auth)
            .send({ caption: '  after  ', visibility: 'FOLLOWERS' })
            .expect(200)
        ).body,
      );
      expect(updated).toMatchObject({
        caption: 'after',
        visibility: 'FOLLOWERS',
      });
      await http()
        .patch(`/v1/posts/${post.id}`)
        .set(a.auth)
        .send({ caption: null })
        .expect(422);

      await http().delete(`/v1/posts/${post.id}`).set(a.auth).expect(204);
      await getPost(post.id, a, 404);
      expect(await postsCount(a.animal.id)).toBe(0);
      await http().delete(`/v1/posts/${post.id}`).set(a.auth).expect(404);
    });
  });

  describe('likes', () => {
    it('is idempotent both ways and maintains likesCount / likedByMe', async () => {
      const a = await actor('Liked');
      const fan = await registerUser(app, { displayName: 'Fan' });
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
      });
      await http().post(`/v1/posts/${post.id}/like`).expect(401);
      await http().post(`/v1/posts/${post.id}/like`).set(fan.auth).expect(204);
      await http().post(`/v1/posts/${post.id}/like`).set(fan.auth).expect(204);
      expect(await getPost(post.id, fan)).toMatchObject({
        likesCount: 1,
        likedByMe: true,
      });
      expect(await getPost(post.id, a)).toMatchObject({
        likesCount: 1,
        likedByMe: false,
      });
      expect((await getPost(post.id)).likedByMe).toBe(false);

      await http()
        .delete(`/v1/posts/${post.id}/like`)
        .set(fan.auth)
        .expect(204);
      await http()
        .delete(`/v1/posts/${post.id}/like`)
        .set(fan.auth)
        .expect(204);
      expect(await getPost(post.id, fan)).toMatchObject({
        likesCount: 0,
        likedByMe: false,
      });
      await http()
        .post(`/v1/posts/${randomUUID()}/like`)
        .set(fan.auth)
        .expect(404);
    });

    it('a double tap (parallel likes) never fails and counts one like', async () => {
      const a = await actor('DoubleTap');
      const fan = await registerUser(app, { displayName: 'Fast Fan' });
      // A few rounds so the race (both see "no like yet") is actually hit.
      for (let round = 0; round < 3; round++) {
        const post = await createTestPost(app, a.auth, {
          animalIds: [a.animal.id],
          photoIds: [a.photoId],
        });
        const results = await Promise.all(
          Array.from({ length: 6 }, () =>
            http().post(`/v1/posts/${post.id}/like`).set(fan.auth),
          ),
        );
        expect(results.map((r) => r.status)).toEqual(Array(6).fill(204));
        expect(await getPost(post.id, fan)).toMatchObject({
          likesCount: 1,
          likedByMe: true,
        });
      }
    });

    it('cannot like a FOLLOWERS post you cannot see', async () => {
      const a = await actor('Private');
      const stranger = await registerUser(app);
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
        visibility: 'FOLLOWERS',
      });
      await http()
        .post(`/v1/posts/${post.id}/like`)
        .set(stranger.auth)
        .expect(404);
      expect((await getPost(post.id, a)).likesCount).toBe(0);
    });
  });

  describe('comments', () => {
    it('creates, lists newest-first with a stable cursor and keeps commentsCount', async () => {
      const a = await actor('Commented');
      const c = await registerUser(app, { displayName: 'Commenter' });
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
      });
      await http()
        .post(`/v1/posts/${post.id}/comments`)
        .send({ body: 'anon' })
        .expect(401);
      const invalid = await http()
        .post(`/v1/posts/${post.id}/comments`)
        .set(c.auth)
        .send({ body: '   ' })
        .expect(422);
      expect(invalid.body.code).toBe(COMMON_ERROR_CODES.VALIDATION_ERROR);
      await http()
        .post(`/v1/posts/${post.id}/comments`)
        .set(c.auth)
        .send({ body: 'x'.repeat(1001) })
        .expect(422);

      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await http()
          .post(`/v1/posts/${post.id}/comments`)
          .set(c.auth)
          .send({ body: `  comment ${i}  ` })
          .expect(201);
        const comment = commentSchema.parse(res.body);
        expect(comment).toMatchObject({
          postId: post.id,
          body: `comment ${i}`,
        });
        expect(comment.author.id).toBe(c.user.id);
        ids.push(comment.id);
      }
      expect((await getPost(post.id)).commentsCount).toBe(5);

      const pages = [];
      let cursor: string | null = null;
      do {
        const url: string = `/v1/posts/${post.id}/comments?limit=2${cursor ? `&cursor=${cursor}` : ''}`;
        const page = commentPageSchema.parse(
          (await http().get(url).expect(200)).body,
        );
        pages.push(page);
        cursor = page.nextCursor;
      } while (cursor);
      expect(pages.map((p) => p.items.length)).toEqual([2, 2, 1]);
      const seen = pages.flatMap((p) => p.items);
      expect(seen.map((x) => x.id)).toEqual([...ids].reverse());
      for (let i = 1; i < seen.length; i++) {
        expect(seen[i - 1]!.createdAt >= seen[i]!.createdAt).toBe(true);
      }
      await http()
        .get(`/v1/posts/${post.id}/comments?cursor=garbage`)
        .expect(400);
    });

    it('lets the comment author and the post author delete; others get 404', async () => {
      const a = await actor('PostAuthor');
      const c = await registerUser(app, { displayName: 'CommentAuthor' });
      const x = await registerUser(app, { displayName: 'Nobody' });
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
      });
      const mk = async () =>
        commentSchema.parse(
          (
            await http()
              .post(`/v1/posts/${post.id}/comments`)
              .set(c.auth)
              .send({ body: 'hi' })
              .expect(201)
          ).body,
        ).id;
      const c1 = await mk();
      const c2 = await mk();
      const c3 = await mk();
      expect((await getPost(post.id)).commentsCount).toBe(3);

      const nobody = await http()
        .delete(`/v1/comments/${c1}`)
        .set(x.auth)
        .expect(404);
      expect(nobody.body.code).toBe(SOCIAL_ERROR_CODES.COMMENT_NOT_FOUND);
      await http().delete(`/v1/comments/${c1}`).expect(401);
      await http().delete(`/v1/comments/${c1}`).set(c.auth).expect(204);
      await http().delete(`/v1/comments/${c2}`).set(a.auth).expect(204);
      await http().delete(`/v1/comments/${c1}`).set(c.auth).expect(404);
      await http().delete(`/v1/comments/nope`).set(c.auth).expect(404);
      expect((await getPost(post.id)).commentsCount).toBe(1);
      const list = commentPageSchema.parse(
        (await http().get(`/v1/posts/${post.id}/comments`).expect(200)).body,
      );
      expect(list.items.map((i) => i.id)).toEqual([c3]);
    });

    it('cannot comment on or list comments of a post you cannot see', async () => {
      const a = await actor('Closed');
      const stranger = await registerUser(app);
      const post = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
        visibility: 'FOLLOWERS',
      });
      await http()
        .post(`/v1/posts/${post.id}/comments`)
        .set(stranger.auth)
        .send({ body: 'hello?' })
        .expect(404);
      await http()
        .get(`/v1/posts/${post.id}/comments`)
        .set(stranger.auth)
        .expect(404);
      await http().get(`/v1/posts/${post.id}/comments`).expect(404);
      await http().get(`/v1/posts/${post.id}/comments`).set(a.auth).expect(200);
    });
  });

  describe('blocks', () => {
    it('hides posts, comments and feed items between the two users, both ways', async () => {
      const a = await actor('Alice');
      const b = await actor('Bob');
      const c = await actor('Carol');
      // Everyone follows Carol's dog; Alice and Bob follow each other's dogs.
      for (const [who, animal] of [
        [a, c.animal],
        [b, c.animal],
        [a, b.animal],
        [b, a.animal],
      ] as const) {
        await http()
          .post(`/v1/animals/${animal.id}/follow`)
          .set(who.auth)
          .expect(204);
      }
      const postA = await createTestPost(app, a.auth, {
        animalIds: [a.animal.id],
        photoIds: [a.photoId],
      });
      const postB = await createTestPost(app, b.auth, {
        animalIds: [b.animal.id],
        photoIds: [b.photoId],
      });
      const postC = await createTestPost(app, c.auth, {
        animalIds: [c.animal.id],
        photoIds: [c.photoId],
      });
      const comment = async (who: TestUser, body: string) =>
        commentSchema.parse(
          (
            await http()
              .post(`/v1/posts/${postC.id}/comments`)
              .set(who.auth)
              .send({ body })
              .expect(201)
          ).body,
        ).id;
      const commentA = await comment(a, 'from alice');
      const commentB = await comment(b, 'from bob');

      const feedIds = async (who: TestUser) =>
        postPageSchema
          .parse(
            (await http().get('/v1/feed/following').set(who.auth).expect(200))
              .body,
          )
          .items.map((p) => p.id);
      const commentIds = async (who?: TestUser) => {
        const req = http().get(`/v1/posts/${postC.id}/comments`);
        if (who) req.set(who.auth);
        return commentPageSchema
          .parse((await req.expect(200)).body)
          .items.map((x) => x.id);
      };
      expect(await feedIds(a)).toEqual(
        expect.arrayContaining([postA.id, postB.id, postC.id]),
      );
      expect(await commentIds(a)).toEqual([commentB, commentA]);

      await http().post(`/v1/users/${b.user.id}/block`).set(a.auth).expect(204);

      await getPost(postA.id, b, 404);
      await getPost(postB.id, a, 404);
      expect((await getPost(postA.id, c)).id).toBe(postA.id);
      const feedA = await feedIds(a);
      expect(feedA).toContain(postA.id);
      expect(feedA).toContain(postC.id);
      expect(feedA).not.toContain(postB.id);
      const feedB = await feedIds(b);
      expect(feedB).toContain(postB.id);
      expect(feedB).not.toContain(postA.id);
      expect(await commentIds(a)).toEqual([commentA]);
      expect(await commentIds(b)).toEqual([commentB]);
      expect(await commentIds(c)).toEqual([commentB, commentA]);
      expect(await commentIds()).toEqual([commentB, commentA]);
      await http()
        .post(`/v1/posts/${postA.id}/comments`)
        .set(b.auth)
        .send({ body: 'still here?' })
        .expect(404);
      await http().post(`/v1/posts/${postB.id}/like`).set(a.auth).expect(404);
      const gridA = postPageSchema.parse(
        (
          await http()
            .get(`/v1/animals/${a.animal.id}/posts`)
            .set(b.auth)
            .expect(200)
        ).body,
      );
      expect(gridA.items).toHaveLength(0);
    });
  });
});
