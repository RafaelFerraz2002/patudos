import { type INestApplication } from '@nestjs/common';
import { privateUserSchema } from '@patudos/shared';
import request from 'supertest';
import { createTestApp } from './create-app.js';
import { registerUser, TEST_PASSWORD } from './helpers.js';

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
