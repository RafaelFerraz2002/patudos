import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fuzzDeterministic } from '../common/geo.js';
import { type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AlertZoneGeoRepository } from './alert-zone.geo.repository.js';
import {
  type AlertZoneDto,
  type AlertZoneResponseDto,
  type PutAlertZoneDto,
} from './dto/notifications.dto.js';

/**
 * The user's alert zone. The centre is never stored as sent: it is shifted ~200 m with a
 * seed derived from the user id, so saving the same point again always yields the same
 * stored point (no fresh samples to average back to the home address).
 */
@Injectable()
export class AlertZoneService {
  private readonly fuzzSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: AlertZoneGeoRepository,
    config: ConfigService<Env, true>,
  ) {
    this.fuzzSecret =
      config.get('GEO_FUZZ_SECRET', { infer: true }) ??
      config.get('JWT_ACCESS_SECRET', { infer: true });
  }

  async get(userId: string): Promise<AlertZoneResponseDto> {
    const zone = await this.geo.find(userId);
    if (!zone?.location) return { zone: null };
    return {
      zone: {
        location: zone.location,
        radiusM: zone.radiusM,
        enabled: zone.enabled,
        updatedAt: zone.updatedAt.toISOString(),
      } satisfies AlertZoneDto,
    };
  }

  async put(
    userId: string,
    dto: PutAlertZoneDto,
  ): Promise<AlertZoneResponseDto> {
    const shifted = fuzzDeterministic(
      { lat: dto.location.lat, lng: dto.location.lng },
      `${userId}:${this.fuzzSecret}`,
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.alertZone.upsert({
        where: { userId },
        create: { userId, radiusM: dto.radiusM, enabled: dto.enabled },
        update: { radiusM: dto.radiusM, enabled: dto.enabled },
      });
      await this.geo.setLocation(userId, shifted, tx);
    });
    return this.get(userId);
  }
}
