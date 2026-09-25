import { type INestApplication } from '@nestjs/common';
import { apiErrorSchema, healthResponseSchema } from '@patudos/shared';
import request from 'supertest';
import { createTestApp } from './create-app.js';

describe('infra (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health reports a working database with PostGIS', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    const body = healthResponseSchema.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.db).toBe(true);
    expect(body.postgis).toMatch(/^\d+\.\d+/);
  });

  it('unknown routes return the standard error shape', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/does-not-exist')
      .expect(404);
    const body = apiErrorSchema.parse(res.body);
    expect(body.code).toBe('NOT_FOUND');
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    expect(res.body.info.title).toBe('Patudos API');
  });
});
