import { type INestApplication } from '@nestjs/common';
import { followerPageSchema, publicAnimalSchema } from '@patudos/shared';
import request from 'supertest';
import { createTestApp } from './create-app.js';
import { createTestAnimal, registerUser } from './helpers.js';

describe('follows & blocks (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('follows an animal (idempotent), updates the counter and followedByMe, and lists followers', async () => {
    const owner = await registerUser(app, { displayName: 'Owner One' });
    const fan = await registerUser(app, { displayName: 'Fan One' });
    const animal = await createTestAnimal(app, owner.auth);

    await http()
      .post(`/v1/animals/${animal.id}/follow`)
      .set(fan.auth)
      .expect(204);
    await http()
      .post(`/v1/animals/${animal.id}/follow`)
      .set(fan.auth)
      .expect(204);

    const seen = publicAnimalSchema.parse(
      (await http().get(`/v1/animals/${animal.id}`).set(fan.auth).expect(200))
        .body,
    );
    expect(seen.followersCount).toBe(1);
    expect(seen.followedByMe).toBe(true);
    const anon = publicAnimalSchema.parse(
      (await http().get(`/v1/animals/${animal.id}`).expect(200)).body,
    );
    expect(anon.followedByMe).toBe(false);

    const followers = followerPageSchema.parse(
      (await http().get(`/v1/animals/${animal.id}/followers`).expect(200)).body,
    );
    expect(followers.items.map((u) => u.id)).toEqual([fan.user.id]);
    expect(followers.nextCursor).toBeNull();

    await http()
      .delete(`/v1/animals/${animal.id}/follow`)
      .set(fan.auth)
      .expect(204);
    const after = publicAnimalSchema.parse(
      (await http().get(`/v1/animals/${animal.id}`).set(fan.auth).expect(200))
        .body,
    );
    expect(after).toMatchObject({ followersCount: 0, followedByMe: false });
  });

  it('parallel follows of the same animal never fail and count one follower', async () => {
    const owner = await registerUser(app, { displayName: 'Owner Race' });
    const fan = await registerUser(app, { displayName: 'Fan Race' });
    // A few rounds so the race (both see "not following yet") is actually hit.
    for (let round = 0; round < 3; round++) {
      const animal = await createTestAnimal(app, owner.auth);
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          http().post(`/v1/animals/${animal.id}/follow`).set(fan.auth),
        ),
      );
      expect(results.map((r) => r.status)).toEqual(Array(6).fill(204));
      const seen = publicAnimalSchema.parse(
        (await http().get(`/v1/animals/${animal.id}`).set(fan.auth).expect(200))
          .body,
      );
      expect(seen).toMatchObject({ followersCount: 1, followedByMe: true });
    }
  });

  it('refuses following your own animal and unknown animals', async () => {
    const owner = await registerUser(app);
    const animal = await createTestAnimal(app, owner.auth);
    const own = await http()
      .post(`/v1/animals/${animal.id}/follow`)
      .set(owner.auth)
      .expect(422);
    expect(own.body.code).toBe('CANNOT_FOLLOW_OWN_ANIMAL');
    await http()
      .post(`/v1/animals/${owner.user.id}/follow`)
      .set(owner.auth)
      .expect(404);
    await http().post(`/v1/animals/${animal.id}/follow`).expect(401);
  });

  it('paginates followers with a stable cursor', async () => {
    const owner = await registerUser(app);
    const animal = await createTestAnimal(app, owner.auth);
    const fans = [];
    for (let i = 0; i < 5; i++) {
      const fan = await registerUser(app, { displayName: `Fan ${i}` });
      await http()
        .post(`/v1/animals/${animal.id}/follow`)
        .set(fan.auth)
        .expect(204);
      fans.push(fan.user.id);
    }
    const page1 = followerPageSchema.parse(
      (
        await http()
          .get(`/v1/animals/${animal.id}/followers?limit=2`)
          .expect(200)
      ).body,
    );
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = followerPageSchema.parse(
      (
        await http()
          .get(
            `/v1/animals/${animal.id}/followers?limit=2&cursor=${page1.nextCursor}`,
          )
          .expect(200)
      ).body,
    );
    const page3 = followerPageSchema.parse(
      (
        await http()
          .get(
            `/v1/animals/${animal.id}/followers?limit=2&cursor=${page2.nextCursor}`,
          )
          .expect(200)
      ).body,
    );
    const all = [...page1.items, ...page2.items, ...page3.items].map(
      (u) => u.id,
    );
    expect(new Set(all).size).toBe(5);
    expect(all.sort()).toEqual([...fans].sort());
    expect(page3.nextCursor).toBeNull();
    await http()
      .get(`/v1/animals/${animal.id}/followers?cursor=garbage`)
      .expect(400);
  });

  it('blocking removes follows both ways, hides the blocked follower and prevents new follows', async () => {
    const a = await registerUser(app, { displayName: 'Alice' });
    const b = await registerUser(app, { displayName: 'Bob' });
    const dogA = await createTestAnimal(app, a.auth, { name: 'Rex' });
    const catB = await createTestAnimal(app, b.auth, {
      name: 'Tom',
      species: 'CAT',
    });
    await http().post(`/v1/animals/${dogA.id}/follow`).set(b.auth).expect(204);
    await http().post(`/v1/animals/${catB.id}/follow`).set(a.auth).expect(204);

    await http().post(`/v1/users/${b.user.id}/block`).set(a.auth).expect(204);

    for (const [animal, viewer] of [
      [dogA, a],
      [catB, b],
    ] as const) {
      const dto = publicAnimalSchema.parse(
        (
          await http()
            .get(`/v1/animals/${animal.id}`)
            .set(viewer.auth)
            .expect(200)
        ).body,
      );
      expect(dto.followersCount).toBe(0);
    }
    const blocked = await http()
      .post(`/v1/animals/${dogA.id}/follow`)
      .set(b.auth)
      .expect(403);
    expect(blocked.body.code).toBe('USER_BLOCKED');
    await http().post(`/v1/animals/${catB.id}/follow`).set(a.auth).expect(403);

    const list = await http().get('/v1/me/blocks').set(a.auth).expect(200);
    expect(list.body.items.map((u: { id: string }) => u.id)).toEqual([
      b.user.id,
    ]);

    const self = await http()
      .post(`/v1/users/${a.user.id}/block`)
      .set(a.auth)
      .expect(422);
    expect(self.body.code).toBe('CANNOT_BLOCK_SELF');

    await http().delete(`/v1/users/${b.user.id}/block`).set(a.auth).expect(204);
    await http().post(`/v1/animals/${dogA.id}/follow`).set(b.auth).expect(204);
  });
});
