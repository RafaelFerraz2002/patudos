import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ALERT_ERROR_CODES,
  type CursorPage,
  hasAnonymousContact,
  QR_ERROR_CODES,
} from '@patudos/shared';
import { AlertsGeoRepository } from '../alerts/alerts.geo.repository.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { SightingsService } from '../alerts/sightings.service.js';
import { makeQrToken } from '../animals/animal-ids.js';
import { type AnimalRow } from '../animals/animal.mapper.js';
import { AnimalsService } from '../animals/animals.service.js';
import { afterResponse } from '../common/after-response.js';
import { hashIp } from '../common/client-ip.js';
import { AppError } from '../common/errors/app-error.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { type LatLng } from '../common/geo.js';
import {
  type CursorQueryDto,
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  toPage,
} from '../common/pagination/cursor.js';
import { type Env } from '../config/env.js';
import { type Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { toPosterLocale } from '../pdf/poster.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { contactRequired, normalizePhone } from '../public/dto/public.dto.js';
import { BlocksService } from '../social/blocks.service.js';
import { UsersService } from '../users/users.service.js';
import {
  type PublicQrFoundDto,
  type PublicQrPageDto,
  type QrInfoDto,
  type QrScanCreatedDto,
  type QrScanDto,
} from './dto/qr.dto.js';
import { QrGeoRepository } from './qr.geo.repository.js';
import {
  qrAppUrl,
  qrScanInclude,
  qrWebUrl,
  toPublicQrAnimalDto,
  toQrScanDto,
} from './qr.mapper.js';
import { QrTagService } from './qr-tag.service.js';

/** Unique-constraint retries when a regenerated token collides (100-bit tokens: never). */
const TOKEN_ATTEMPTS = 2;

function qrNotFound(): AppError {
  return new AppError(
    QR_ERROR_CODES.QR_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'QR code not found',
  );
}

/** Scans the owner sees: anonymous ones and those of users not blocked either way. */
function visibleScans(hidden: string[]): Prisma.QrScanWhereInput {
  return hidden.length
    ? { OR: [{ scannerId: null }, { scannerId: { notIn: hidden } }] }
    : {};
}

/** A filled honeypot means a bot: the request is dropped silently. */
const isBot = (website: string | undefined) => !!website?.trim();

/**
 * The collar QR: the owner's tag (PNG/PDF, token regeneration, scans inbox) and the public
 * page the QR opens (`/q/:token`) with its "Encontrei este animal" form. The token is only
 * ever returned to the owner; public responses identify the animal by the URL alone.
 */
@Injectable()
export class QrService {
  private readonly webBaseUrl: string;
  private readonly ipSecret: string;
  private readonly scanInclude: ReturnType<typeof qrScanInclude>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
    private readonly users: UsersService,
    private readonly alerts: AlertsService,
    private readonly alertsGeo: AlertsGeoRepository,
    private readonly sightings: SightingsService,
    private readonly notifications: NotificationsService,
    private readonly blocks: BlocksService,
    private readonly geo: QrGeoRepository,
    private readonly tags: QrTagService,
    config: ConfigService<Env, true>,
  ) {
    this.webBaseUrl = config.get('WEB_BASE_URL', { infer: true });
    this.ipSecret =
      config.get('IP_HASH_SECRET', { infer: true }) ??
      config.get('JWT_ACCESS_SECRET', { infer: true });
    this.scanInclude = qrScanInclude(users);
  }

  // ---------- owner ----------

  async info(ownerId: string, animalId: string): Promise<QrInfoDto> {
    const animal = await this.animals.findOwnedOrThrow(animalId, ownerId);
    return this.toInfo(ownerId, animal.id, animal.qrToken);
  }

  async png(ownerId: string, animalId: string): Promise<Buffer> {
    const animal = await this.animals.findOwnedOrThrow(animalId, ownerId);
    return this.tags.png(qrWebUrl(this.webBaseUrl, animal.qrToken));
  }

  /** The printable tag, in the owner's language. */
  async pdf(ownerId: string, animalId: string): Promise<Buffer> {
    const animal = await this.animals.findOwnedOrThrow(animalId, ownerId);
    const owner = await this.prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
      select: { locale: true },
    });
    return this.tags.render(
      animal,
      qrWebUrl(this.webBaseUrl, animal.qrToken),
      toPosterLocale(owner.locale),
    );
  }

  /** New token: the old URL (and every printed tag) stops working immediately. */
  async regenerate(ownerId: string, animalId: string): Promise<QrInfoDto> {
    const animal = await this.animals.findOwnedOrThrow(animalId, ownerId);
    for (let attempt = 1; ; attempt++) {
      try {
        const row = await this.prisma.animal.update({
          where: { id: animal.id },
          data: { qrToken: makeQrToken() },
          select: { id: true, qrToken: true },
        });
        return this.toInfo(ownerId, row.id, row.qrToken);
      } catch (err) {
        if (
          attempt < TOKEN_ATTEMPTS &&
          uniqueViolation(err)?.includes('qrToken')
        )
          continue;
        throw err;
      }
    }
  }

  /**
   * Finds sent from the QR page, newest first. Exact points and contact phones: this is the
   * owner's inbox. Scans by users blocked either way are hidden, like everywhere else.
   */
  async scans(
    ownerId: string,
    animalId: string,
    query: CursorQueryDto,
  ): Promise<CursorPage<QrScanDto>> {
    const animal = await this.animals.findOwnedOrThrow(animalId, ownerId);
    const hidden = await this.blocks.hiddenUserIds(ownerId);
    const rows = await this.prisma.qrScan.findMany({
      where: {
        animalId: animal.id,
        AND: [cursorWhere(decodeCursor(query.cursor)), visibleScans(hidden)],
      },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: this.scanInclude,
    });
    const locations = await this.geo.readLocations(
      rows.slice(0, query.limit).map((r) => r.id),
    );
    return toPage(rows, query.limit, (row) =>
      toQrScanDto(row, this.users, locations.get(row.id) ?? null),
    );
  }

  // ---------- public ----------

  /**
   * `GET /public/qr/:token`. Unknown (or regenerated) tokens and animals of suspended owners
   * are 404 QR_NOT_FOUND. Deleted accounts take their animals with them (cascade).
   */
  async publicPage(token: string): Promise<PublicQrPageDto> {
    const animal = await this.findByToken(token);
    const alert = await this.prisma.lostAlert.findFirst({
      where: { animalId: animal.id, status: 'ACTIVE' },
      include: this.alerts.include,
    });
    return {
      animal: toPublicQrAnimalDto(this.animals.toPublicDto(animal)),
      activeAlert: alert ? await this.alerts.toDto(alert, null) : null,
      appUrl: qrAppUrl(token),
    };
  }

  /**
   * "Encontrei este animal" from the QR page. Stores a QrScan (exact point, contact phone,
   * IP hash for anonymous scanners). When the animal has an ACTIVE alert the find is also a
   * HAVE_IT sighting on it, created without its own push: the owner gets one QR_SCAN
   * notification. The owner scanning their own tag (a test) is stored but notifies nobody.
   * A signed-in scanner blocked either way with the owner gets 404. An anonymous one must leave
   * a phone or a message of 10+ characters (422 CONTACT_REQUIRED). null = honeypot filled.
   */
  async found(
    token: string,
    dto: PublicQrFoundDto,
    scannerId: string | null,
    ip: string,
  ): Promise<QrScanCreatedDto | null> {
    if (isBot(dto.website)) return null;
    const animal = await this.findByToken(token);
    // Without an account the owner can only answer through the phone or the message.
    if (!scannerId && !hasAnonymousContact(dto.message, dto.contactPhone))
      throw contactRequired();
    const isOwner = scannerId === animal.ownerId;
    if (
      scannerId &&
      !isOwner &&
      (await this.blocks.isBlockedEitherWay(animal.ownerId, scannerId))
    )
      throw qrNotFound();

    const ipHash = scannerId ? null : hashIp(ip, this.ipSecret);
    const contactPhone = dto.contactPhone
      ? normalizePhone(dto.contactPhone)
      : null;
    const message = dto.message || null;
    const location = dto.location ?? null;

    // The scan first: whatever happens next, a find is never lost and no sighting is left
    // without its scan.
    const scanId = await this.prisma.$transaction(async (tx) => {
      const row = await tx.qrScan.create({
        data: { animalId: animal.id, scannerId, message, contactPhone, ipHash },
        select: { id: true },
      });
      if (location) await this.geo.setLocation(tx, row.id, location);
      return row.id;
    });

    const haveIt = isOwner
      ? null
      : await this.haveItSighting(animal.id, scannerId, {
          location,
          message,
          contactPhone,
          ipHash,
        });
    if (haveIt) {
      await this.prisma.qrScan.update({
        where: { id: scanId },
        data: { sightingId: haveIt.sightingId },
      });
    }

    if (!isOwner) {
      afterResponse('qr-scan', () =>
        this.notifications.notifyUser(animal.ownerId, 'QR_SCAN', {
          animalId: animal.id,
          scanId,
          animalName: animal.name,
          hasContact: !!contactPhone,
          // Found while lost: the tap opens the alert on this find (its HAVE_IT sighting).
          ...(haveIt ?? {}),
        }),
      );
    }
    return { id: scanId };
  }

  // ---------- helpers ----------

  private async findByToken(token: string): Promise<AnimalRow> {
    const animal = await this.prisma.animal.findFirst({
      where: { qrToken: token, owner: { status: { not: 'SUSPENDED' } } },
      include: this.animals.include,
    });
    if (!animal) throw qrNotFound();
    return animal;
  }

  /**
   * The HAVE_IT sighting on the animal's ACTIVE alert, if any. Without a location the
   * alert's last-seen point (already public) is both the exact and the public point.
   */
  private async haveItSighting(
    animalId: string,
    scannerId: string | null,
    find: {
      location: LatLng | null;
      message: string | null;
      contactPhone: string | null;
      ipHash: string | null;
    },
  ): Promise<{ alertId: string; sightingId: string } | null> {
    const alert = await this.prisma.lostAlert.findFirst({
      where: { animalId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!alert) return null;
    const lastSeen = find.location
      ? null
      : ((await this.alertsGeo.readLastSeen([alert.id])).get(alert.id) ?? null);
    const point = find.location ?? lastSeen;
    // Never happens for alerts created by the API (lastSeenLocation is required).
    if (!point) return null;
    try {
      const { sighting } = await this.sightings.create(
        alert.id,
        scannerId,
        {
          seenAt: new Date().toISOString(),
          location: point,
          note: find.message,
        },
        {
          kind: 'HAVE_IT',
          contactPhone: find.contactPhone,
          ipHash: find.ipHash,
          publicLocation: lastSeen ?? undefined,
          locationProvided: !!find.location,
          skipNotify: true,
        },
      );
      return { alertId: alert.id, sightingId: sighting.id };
    } catch (err) {
      // Resolved or deleted in the meantime: the find is still stored (and notified) as a scan.
      if (
        err instanceof AppError &&
        (err.code === ALERT_ERROR_CODES.ALERT_NOT_ACTIVE ||
          err.code === ALERT_ERROR_CODES.ALERT_NOT_FOUND)
      )
        return null;
      throw err;
    }
  }

  private async toInfo(
    ownerId: string,
    animalId: string,
    token: string,
  ): Promise<QrInfoDto> {
    const hidden = await this.blocks.hiddenUserIds(ownerId);
    const stats = await this.prisma.qrScan.aggregate({
      where: { animalId, ...visibleScans(hidden) },
      _count: { _all: true },
      _max: { createdAt: true },
    });
    return {
      token,
      url: qrWebUrl(this.webBaseUrl, token),
      pngUrl: `/v1/animals/${animalId}/qr.png`,
      pdfUrl: `/v1/animals/${animalId}/qr.pdf`,
      scansCount: stats._count._all,
      lastScanAt: stats._max.createdAt?.toISOString() ?? null,
    };
  }
}
