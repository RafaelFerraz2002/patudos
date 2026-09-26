import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { COMMON_ERROR_CODES } from '@patudos/shared';
import { AppError } from '../common/errors/app-error.js';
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
 * stored point (no fresh samples to average back to the home address). Saves without a
 * `location` keep the stored point, so re-saving the radius or the switch never shifts the
 * already-shifted point again.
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
    const { location } = dto;
    if (!location) {
      if (!(await this.geo.find(userId))?.location) throw locationRequired();
      await this.prisma.alertZone.update({
        where: { userId },
        data: { radiusM: dto.radiusM, enabled: dto.enabled },
      });
      return this.get(userId);
    }
    const shifted = fuzzDeterministic(
      { lat: location.lat, lng: location.lng },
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

function locationRequired(): AppError {
  return new AppError(
    COMMON_ERROR_CODES.VALIDATION_ERROR,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'location is required to create the alert zone',
    [{ field: 'location', constraints: ['required'] }],
  );
}
