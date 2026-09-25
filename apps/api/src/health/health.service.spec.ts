import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  async function build(queryRaw: () => Promise<unknown>) {
    const moduleRef = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: PrismaService, useValue: { $queryRaw: queryRaw } },
      ],
    }).compile();
    return moduleRef.get(HealthService);
  }

  it('reports ok when the database answers with a PostGIS version', async () => {
    const service = await build(async () => [{ v: '3.5.0' }]);
    const result = await service.check();
    expect(result.status).toBe('ok');
    expect(result.db).toBe(true);
    expect(result.postgis).toBe('3.5.0');
  });

  it('reports degraded when the database is unreachable', async () => {
    const service = await build(async () => {
      throw new Error('ECONNREFUSED');
    });
    const result = await service.check();
    expect(result).toMatchObject({
      status: 'degraded',
      db: false,
      postgis: null,
    });
  });
});
