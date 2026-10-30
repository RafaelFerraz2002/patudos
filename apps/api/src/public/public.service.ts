import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { COMMON_ERROR_CODES, hasAnonymousContact } from '@patudos/shared';
import { AlertsGeoRepository } from '../alerts/alerts.geo.repository.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { SightingsService } from '../alerts/sightings.service.js';
import { hashIp } from '../common/client-ip.js';
import { AppError } from '../common/errors/app-error.js';
import { type Env } from '../config/env.js';
import {
  contactRequired,
  normalizePhone,
  type PublicAlertDto,
  type PublicHaveItDto,
  type PublicSightingCreatedDto,
  type PublicSightingDto,
} from './dto/public.dto.js';

/** Sightings shown on the public page. */
export const PUBLIC_SIGHTINGS_MAX = 20;

/** A filled honeypot means a bot: the request is dropped silently. */
const isBot = (website: string | undefined) => !!website?.trim();

/**
 * The anonymous web side of an alert (`/a/:slug`). Reads are always anonymous (no viewer),
 * writes are anonymous sightings identified only by a keyed hash of the client IP.
 * Sighting creation, notifications and point fuzzing stay in SightingsService.
 */
@Injectable()
export class PublicService {
  private readonly ipSecret: string;

  constructor(
    private readonly alerts: AlertsService,
    private readonly sightings: SightingsService,
    private readonly alertsGeo: AlertsGeoRepository,
    config: ConfigService<Env, true>,
  ) {
    this.ipSecret =
      config.get('IP_HASH_SECRET', { infer: true }) ??
      config.get('JWT_ACCESS_SECRET', { infer: true });
  }

  async getAlert(slug: string): Promise<PublicAlertDto> {
    const row = await this.alerts.findPublicBySlug(slug);
    // A FOUND alert's page has no map (no exact point), so no sightings either.
    const [alert, sightings] = await Promise.all([
      this.alerts.toDto(row, null),
      row.status === 'ACTIVE'
        ? this.sightings.latestPublic(row.id, PUBLIC_SIGHTINGS_MAX)
        : [],
    ]);
    return { ...alert, sightings };
  }

  /** "Vi este animal". null = honeypot filled (nothing stored). */
  async reportSighting(
    slug: string,
    dto: PublicSightingDto,
    ip: string,
  ): Promise<PublicSightingCreatedDto | null> {
    if (isBot(dto.website)) return null;
    const alert = await this.alerts.findPublicBySlug(slug);
    const { sighting } = await this.sightings.create(
      alert.id,
      null,
      {
        seenAt: dto.seenAt,
        location: dto.location,
        note: dto.note,
      },
      { kind: 'SEEN', ipHash: hashIp(ip, this.ipSecret) },
    );
    return { id: sighting.id };
  }

  /**
   * "Encontrei este animal": a HAVE_IT sighting seen now. Without a location the alert's
   * last-seen point is used as both the exact and the public point (it is public already).
   * Needs a phone or a long enough note (422 CONTACT_REQUIRED): an anonymous finder can't be
   * messaged. SightingsService notifies the owner (HAVE_IT). null = honeypot filled.
   */
  async reportHaveIt(
    slug: string,
    dto: PublicHaveItDto,
    ip: string,
  ): Promise<PublicSightingCreatedDto | null> {
    if (isBot(dto.website)) return null;
    const alert = await this.alerts.findPublicBySlug(slug);
    if (!hasAnonymousContact(dto.note, dto.contactPhone))
      throw contactRequired();
    const lastSeen = dto.location
      ? null
      : (await this.alertsGeo.readLastSeen([alert.id])).get(alert.id);
    const location = dto.location ?? lastSeen;
    // Never happens for alerts created by the API (lastSeenLocation is required).
    if (!location) {
      throw new AppError(
        COMMON_ERROR_CODES.VALIDATION_ERROR,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Validation failed',
        [
          {
            field: 'location',
            constraints: ['location is required for this alert'],
          },
        ],
      );
    }

    const { sighting } = await this.sightings.create(
      alert.id,
      null,
      { seenAt: new Date().toISOString(), location, note: dto.note },
      {
        kind: 'HAVE_IT',
        contactPhone: dto.contactPhone
          ? normalizePhone(dto.contactPhone)
          : null,
        ipHash: hashIp(ip, this.ipSecret),
        publicLocation: lastSeen ?? undefined,
        locationProvided: !!dto.location,
      },
    );
    return { id: sighting.id };
  }

  poster(slug: string): Promise<{ pdf: Buffer; slug: string }> {
    return this.alerts.publicPoster(slug);
  }
}
