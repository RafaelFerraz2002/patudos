import { createRequire } from 'node:module';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { type HealthDto } from './health.dto.js';

const { version } = createRequire(import.meta.url)('../../package.json') as {
  version: string;
};

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthDto> {
    let db = false;
    let postgis: string | null = null;
    try {
      const rows = await this.prisma.$queryRaw<
        { v: string }[]
      >`SELECT PostGIS_Lib_Version() AS v`;
      db = true;
      postgis = rows[0]?.v ?? null;
    } catch (err) {
      this.logger.warn(
        `database check failed: ${err instanceof Error ? err.message : err}`,
      );
    }
    return {
      status: db && postgis ? 'ok' : 'degraded',
      version,
      db,
      postgis,
      timestamp: new Date().toISOString(),
    };
  }
}
