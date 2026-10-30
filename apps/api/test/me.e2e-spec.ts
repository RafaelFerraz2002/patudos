import { type INestApplication } from '@nestjs/common';
import {
  addDaysIso,
  LEGAL_VERSION,
  lisbonTodayIso,
  privateUserSchema,
} from '@patudos/shared';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-app.js';
import { createTestAnimal, registerUser, TEST_PASSWORD } from './helpers.js';

describe('me (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /me returns the private profile', async () => {
    const { auth, email } = await registerUser(app);
    const res = await http().get('/v1/me').set(auth).expect(200);
    const me = privateUserSchema.parse(res.body);
    expect(me.email).toBe(email);
    expect(me.avatar).toBeNull();
    expect(me.healthReminders).toBe(true);
    expect(me.authMethods).toEqual(['PASSWORD']);
  });

  it('GET /me lists GOOGLE in authMethods once a Google account is linked, never its sub', async () => {
    const { auth, user } = await registerUser(app);
    const subject = `sub-${user.id}`;
    await app.get(PrismaService).authIdentity.create({
      data: { userId: user.id, provider: 'GOOGLE', subject },
    });
    const res = await http().get('/v1/me').set(auth).expect(200);
    expect(privateUserSchema.parse(res.body).authMethods).toEqual([
      'PASSWORD',
      'GOOGLE',
    ]);
    expect(JSON.stringify(res.body)).not.toContain(subject);
  });

  it('PATCH /me turns health reminders off and on', async () => {
    const { auth } = await registerUser(app);
    await http()
      .patch('/v1/me')
      .set(auth)
      .send({ healthReminders: false })
      .expect(200)
      .expect((r) => expect(r.body.healthReminders).toBe(false));
    const me = await http().get('/v1/me').set(auth).expect(200);
    expect(me.body.healthReminders).toBe(false);
    // Other fields leave it alone.
    await http()
      .patch('/v1/me')
      .set(auth)
      .send({ displayName: 'Sem Lembretes' })
      .expect(200)
      .expect((r) => expect(r.body.healthReminders).toBe(false));
    await http()
      .patch('/v1/me')
      .set(auth)
      .send({ healthReminders: 'sim' })
      .expect(422);
    // null is not "absent": a 422, never a 500 from the non-nullable column (same for locale).
    for (const body of [{ healthReminders: null }, { locale: null }]) {
      await http()
        .patch('/v1/me')
        .set(auth)
        .send(body)
        .expect(422)
        .expect((r) => expect(r.body.code).toBe('VALIDATION_ERROR'));
    }
    await http()
      .patch('/v1/me')
      .set(auth)
      .send({ healthReminders: true })
      .expect(200)
      .expect((r) => expect(r.body.healthReminders).toBe(true));
  });

  it('PATCH /me updates name, phone and locale and validates input', async () => {
    const { auth } = await registerUser(app);
    const res = await http()
      .patch('/v1/me')
      .set(auth)
      .send({
        displayName: 'Rui Costa',
        phone: '+351 912 345 678',
        locale: 'en',
      })
      .expect(200);
    expect(res.body).toMatchObject({
      displayName: 'Rui Costa',
      phone: '+351912345678',
      locale: 'en',
    });

    await http()
      .patch('/v1/me')
      .set(auth)
      .send({ phone: null })
      .expect(200)
      .expect((r) => expect(r.body.phone).toBeNull());
    await http().patch('/v1/me').set(auth).send({ phone: 'abc' }).expect(422);
    await http().patch('/v1/me').set(auth).send({ locale: 'fr' }).expect(422);
    // Unknown avatar photo (or someone else's) is a 404.
    const other = await registerUser(app);
    await http()
      .patch('/v1/me')
      .set(auth)
      .send({ avatarPhotoId: other.user.id })
      .expect(404);
  });

  it('GET /me/export returns all personal data as JSON', async () => {
    const { auth, email } = await registerUser(app, {
      displayName: 'Export Me',
    });
    const res = await http().get('/v1/me/export').set(auth).expect(200);
    expect(res.headers['content-disposition']).toContain('patudos-export.json');
    expect(res.body.user).toMatchObject({ email, displayName: 'Export Me' });
    expect(res.body.animals).toEqual([]);
    expect(res.body.exportedAt).toBeDefined();
    expect(res.body.user.healthReminders).toBe(true);
    expect(res.body.user.termsVersion).toBe(LEGAL_VERSION);
    expect(Date.parse(res.body.user.termsAcceptedAt)).not.toBeNaN();
    expect(res.body.user.linkedAccounts).toEqual([]);
  });

  it('GET /me/export lists the linked Google account with its sub (decision 245)', async () => {
    const { auth, user } = await registerUser(app);
    const subject = `sub-${user.id}`;
    await app.get(PrismaService).authIdentity.create({
      data: { userId: user.id, provider: 'GOOGLE', subject },
    });
    const res = await http().get('/v1/me/export').set(auth).expect(200);
    expect(res.body.user.linkedAccounts).toEqual([
      { provider: 'GOOGLE', subject, createdAt: expect.any(String) },
    ]);
  });

  it('GET /me/export includes each animal health booklet, oldest first', async () => {
    const { auth } = await registerUser(app);
    const animal = await createTestAnimal(app, auth, { name: 'Bolinhas' });
    const today = lisbonTodayIso(new Date());
    const post = (body: Record<string, unknown>) =>
      http()
        .post(`/v1/animals/${animal.id}/health`)
        .set(auth)
        .send(body)
        .expect(201);
    const weight = await post({
      type: 'WEIGHT',
      date: today,
      weightKg: 12.4,
    });
    const rabies = await post({
      type: 'VACCINE',
      date: addDaysIso(today, -30),
      title: 'Raiva',
      notes: 'Lote 42',
      nextDueAt: addDaysIso(today, 335),
    });
    const res = await http().get('/v1/me/export').set(auth).expect(200);
    const [exported] = res.body.animals as {
      id: string;
      healthEntries: Record<string, unknown>[];
    }[];
    expect(exported!.id).toBe(animal.id);
    expect(exported!.healthEntries).toEqual([
      {
        id: rabies.body.id,
        type: 'VACCINE',
        date: addDaysIso(today, -30),
        title: 'Raiva',
        weightKg: null,
        notes: 'Lote 42',
        nextDueAt: addDaysIso(today, 335),
        createdAt: rabies.body.createdAt,
        updatedAt: rabies.body.updatedAt,
      },
      {
        id: weight.body.id,
        type: 'WEIGHT',
        date: today,
        title: null,
        weightKg: 12.4,
        notes: null,
        nextDueAt: null,
        createdAt: weight.body.createdAt,
        updatedAt: weight.body.updatedAt,
      },
    ]);
  });

  it('DELETE /me requires the password and then really deletes the account', async () => {
    const { auth, email, tokens } = await registerUser(app);
    const wrong = await http()
      .delete('/v1/me')
      .set(auth)
      .send({ password: 'nope-nope' })
      .expect(401);
    expect(wrong.body.code).toBe('WRONG_PASSWORD');

    await http()
      .delete('/v1/me')
      .set(auth)
      .send({ password: TEST_PASSWORD })
      .expect(204);

    await http().get('/v1/me').set(auth).expect(401);
    await http()
      .post('/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(401);
    await http()
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    // The email is free again.
    await registerUser(app, { email });
  });
});
