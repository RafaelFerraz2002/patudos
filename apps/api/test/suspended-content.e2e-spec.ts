import { type INestApplication } from '@nestjs/common';
import { commentPageSchema, postPageSchema } from '@patudos/shared';
import request from 'supertest';
import { type PrismaService } from '../src/prisma/prisma.service.js';
import {
  type TestUser,
  createReadyPhotoRow,
  createTestAnimal,
  createTestPost,
  insertTestPost,
  registerUser,
  remoteSpot,
} from './helpers.js';

/**
 * A SUSPENDED account disappears from the social side for everyone (decision 13 of the
 * 2026-10-26 review, #53): its posts, comments, animals and follower entries. The suspension
 * itself only flips User.status, so these are read-time rules.
 */
describe('suspended accounts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const [{ createTestApp }, { PrismaService }] = await Promise.all([
      import('./create-app.js'),
      import('../src/prisma/prisma.service.js'),
    ]);
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    await app.close();
  });

  async function actor(displayName: string) {
    const user = await registerUser(app, { displayName });
    const animal = await createTestAnimal(app, user.auth, {
      name: `${displayName}'s dog`,
    });
    const photoId = await createReadyPhotoRow(app, user.user.id);
    return { ...user, animal, photoId };
  }

  const suspend = (who: TestUser) =>
    prisma.user.update({
      where: { id: who.user.id },
      data: { status: 'SUSPENDED' },
    });

  /**
   * `bad` (to be suspended) and `good` each have an animal and a located PUBLIC post;
   * `bad` commented on `good`'s post and `viewer` follows `bad`'s animal.
   */
  async function scenario() {
    const spot = remoteSpot();
    const bad = await actor('Suspenso');
    const good = await actor('Ativo');
    const viewer = await registerUser(app, { displayName: 'Leitor' });
    const badPost = await createTestPost(app, bad.auth, {
      animalIds: [bad.animal.id],
      photoIds: [bad.photoId],
      location: spot,
    });
    const goodPost = await createTestPost(app, good.auth, {
      animalIds: [good.animal.id],
      photoIds: [good.photoId],
      location: spot,
    });
    const comment = async (who: TestUser, body: string) =>
      (
        await http()
          .post(`/v1/posts/${goodPost.id}/comments`)
          .set(who.auth)
          .send({ body })
          .expect(201)
      ).body as { id: string };
    const badComment = await comment(bad, 'Comentário suspenso');
    const goodComment = await comment(good, 'Comentário ativo');
    await http()
      .post(`/v1/animals/${bad.animal.id}/follow`)
      .set(viewer.auth)
      .expect(204);
    return {
      spot,
      bad,
      good,
      viewer,
      badPost,
      goodPost,
      badComment,
      goodComment,
    };
  }

  async function feedIds(url: string, viewer?: TestUser): Promise<string[]> {
    const req = http().get(url);
    if (viewer) req.set(viewer.auth);
    const res = await req.expect(200);
    return postPageSchema.parse(res.body).items.map((p) => p.id);
  }

  it("hides a suspended author's post from everyone", async () => {
    const { bad, viewer, badPost } = await scenario();
    await http().get(`/v1/posts/${badPost.id}`).expect(200);
    await suspend(bad);

    for (const auth of [viewer.auth, {}]) {
      const res = await http()
        .get(`/v1/posts/${badPost.id}`)
        .set(auth)
        .expect(404);
      expect(res.body.code).toBe('POST_NOT_FOUND');
    }
    await http()
      .post(`/v1/posts/${badPost.id}/like`)
      .set(viewer.auth)
      .expect(404);
    await http()
      .post(`/v1/posts/${badPost.id}/comments`)
      .set(viewer.auth)
      .send({ body: 'Olá' })
      .expect(404);
  });

  it('drops the post from the following and nearby feeds', async () => {
    const { spot, bad, viewer, badPost, goodPost } = await scenario();
    const nearby = `/v1/feed/nearby?lat=${spot.lat}&lng=${spot.lng}&radiusKm=1&limit=50`;
    expect(await feedIds('/v1/feed/following?limit=50', viewer)).toContain(
      badPost.id,
    );
    expect(await feedIds(nearby)).toContain(badPost.id);
    await suspend(bad);

    expect(await feedIds('/v1/feed/following?limit=50', viewer)).not.toContain(
      badPost.id,
    );
    for (const who of [undefined, viewer]) {
      const ids = await feedIds(nearby, who);
      expect(ids).not.toContain(badPost.id);
      expect(ids).toContain(goodPost.id);
    }
  });

  it("drops a suspended owner's FOLLOWERS post from their followers' feed", async () => {
    const { bad, viewer } = await scenario();
    const followersOnly = await createTestPost(app, bad.auth, {
      animalIds: [bad.animal.id],
      photoIds: [bad.photoId],
      visibility: 'FOLLOWERS',
    });
    expect(await feedIds('/v1/feed/following?limit=50', viewer)).toContain(
      followersOnly.id,
    );
    await suspend(bad);

    expect(await feedIds('/v1/feed/following?limit=50', viewer)).not.toContain(
      followersOnly.id,
    );
    await http()
      .get(`/v1/posts/${followersOnly.id}`)
      .set(viewer.auth)
      .expect(404);
  });

  it("hides a suspended author's comments but keeps the post they were on", async () => {
    const { bad, viewer, goodPost, badComment, goodComment } = await scenario();
    await suspend(bad);

    await http().get(`/v1/posts/${goodPost.id}`).set(viewer.auth).expect(200);
    for (const auth of [viewer.auth, {}]) {
      const res = await http()
        .get(`/v1/posts/${goodPost.id}/comments?limit=50`)
        .set(auth)
        .expect(200);
      const ids = commentPageSchema.parse(res.body).items.map((c) => c.id);
      expect(ids).not.toContain(badComment.id);
      expect(ids).toContain(goodComment.id);
    }
  });

  it("keeps an active user's post that tags a suspended owner's animal", async () => {
    const { bad, good } = await scenario();
    const postId = await insertTestPost(app, {
      authorId: good.user.id,
      animalIds: [bad.animal.id],
      photoIds: [],
    });
    await suspend(bad);

    await http().get(`/v1/posts/${postId}`).expect(200);
  });

  it("hides a suspended owner's animal profile, grid and followers", async () => {
    const { bad, viewer } = await scenario();
    const animalUrl = `/v1/animals/${bad.animal.id}`;
    await http().get(animalUrl).expect(200);
    await suspend(bad);

    for (const auth of [viewer.auth, {}]) {
      for (const url of [
        animalUrl,
        `${animalUrl}/posts`,
        `${animalUrl}/followers`,
      ]) {
        const res = await http().get(url).set(auth).expect(404);
        expect(res.body.code).toBe('ANIMAL_NOT_FOUND');
      }
    }
    const third = await registerUser(app);
    const follow = await http()
      .post(`${animalUrl}/follow`)
      .set(third.auth)
      .expect(404);
    expect(follow.body.code).toBe('ANIMAL_NOT_FOUND');
    // Unfollowing always works, so a follower can still tidy up.
    await http().delete(`${animalUrl}/follow`).set(viewer.auth).expect(204);
  });

  it("drops suspended followers from an active owner's animal", async () => {
    const { bad, good, viewer } = await scenario();
    for (const who of [bad, viewer]) {
      await http()
        .post(`/v1/animals/${good.animal.id}/follow`)
        .set(who.auth)
        .expect(204);
    }
    await suspend(bad);

    const res = await http()
      .get(`/v1/animals/${good.animal.id}/followers?limit=50`)
      .expect(200);
    const ids = (res.body.items as { id: string }[]).map((u) => u.id);
    expect(ids).not.toContain(bad.user.id);
    expect(ids).toContain(viewer.user.id);
  });
});
