import { ConfigService } from '@nestjs/config';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type CursorPage,
  MEDIA_ERROR_CODES,
  ORG_PAGE_FOUND_REPORTS,
  ORGANIZATION_ERROR_CODES,
} from '@patudos/shared';
import { makePublicSlug } from '../animals/animal-ids.js';
import { AppError } from '../common/errors/app-error.js';
import { type Env } from '../config/env.js';
import { uniqueViolation } from '../common/errors/unique-violation.js';
import { metresToKm1 } from '../common/geo.js';
import { normalizePhone } from '../common/phone.js';
import { type FoundReportDto } from '../found/dto/found.dto.js';
import { FoundService } from '../found/found.service.js';
import { type Prisma } from '../generated/prisma/client.js';
import { photoObjectKeys } from '../media/photo.mapper.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  type NearbyOrganizationDto,
  type NearbyOrganizationsQueryDto,
  type OrganizationInputDto,
  type OrganizationPatchDto,
  type OwnOrganizationDto,
  type PublicOrganizationDto,
  type PublicOrganizationPageDto,
} from './dto/organization.dto.js';
import { decodeOrgCursor, encodeOrgCursor } from './org-cursor.js';
import { changedReviewFields, nextVerificationState } from './org-state.js';
import { orgVisibleWhere, publicOrgWhere } from './org-visibility.js';
import {
  orgInclude,
  type OrgRow,
  toOwnOrgDto,
  toPublicOrgDto,
} from './organization.mapper.js';
import { OrganizationsGeoRepository } from './organizations.geo.repository.js';

const SLUG_ATTEMPTS = 3;
/** Concurrent writes (an admin reviewing while the owner edits) are retried this often. */
const EDIT_ATTEMPTS = 3;

export function orgNotFound(): AppError {
  return new AppError(
    ORGANIZATION_ERROR_CODES.ORG_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Organization not found',
  );
}

/**
 * The organization's own request (`/me/organization`, always the caller's — no id is ever
 * taken from the client, so another user's organization is unreachable by design) and the
 * public reads (`/organizations/*`, `/public/organizations/:slug`). What is public is decided
 * only by org-visibility.ts. Reviews by admins live in OrganizationReviewService.
 */
@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  private readonly webBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly blocks: BlocksService,
    private readonly found: FoundService,
    private readonly geo: OrganizationsGeoRepository,
    config: ConfigService<Env, true>,
  ) {
    this.webBaseUrl = config.get('WEB_BASE_URL', { infer: true });
  }

  // ---------- own organization ----------

  async getMine(userId: string): Promise<OwnOrganizationDto> {
    return this.toOwnDto(await this.findMineOrThrow(userId));
  }

  /** Request (decision O2): PENDING, and the account becomes ORGANIZATION right away (67). */
  async create(
    userId: string,
    dto: OrganizationInputDto,
  ): Promise<OwnOrganizationDto> {
    const existing = await this.prisma.organization.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (existing) throw alreadyExists();
    if (dto.logoPhotoId) await this.checkLogo(userId, dto.logoPhotoId);

    for (let attempt = 1; ; attempt += 1) {
      try {
        const id = await this.prisma.$transaction(async (tx) => {
          const row = await tx.organization.create({
            data: {
              userId,
              kind: dto.kind,
              name: dto.name,
              // Fixed from now on: shared links survive a rename (decision 70).
              publicSlug: makePublicSlug(dto.name),
              description: dto.description || null,
              addressText: dto.addressText,
              phone: normalizePhone(dto.phone),
              website: dto.website || null,
              contactEmail: dto.contactEmail || null,
              openingHours: dto.openingHours || null,
              logoPhotoId: dto.logoPhotoId ?? null,
              nif: dto.nif || null,
            },
            select: { id: true },
          });
          await this.geo.setLocation(tx, row.id, dto.location);
          await tx.user.update({
            where: { id: userId },
            data: { accountType: 'ORGANIZATION' },
          });
          return row.id;
        });
        return this.toOwnDto(
          await this.prisma.organization.findUniqueOrThrow({
            where: { id },
            include: orgInclude,
          }),
        );
      } catch (err) {
        const violated = uniqueViolation(err);
        // Two concurrent requests from the same account: the loser gets 409.
        if (violated?.includes('userId')) throw alreadyExists();
        if (violated !== null && attempt < SLUG_ATTEMPTS) continue;
        throw err;
      }
    }
  }

  /**
   * Edit (and resubmit, decision 68). The new verification state comes from
   * org-state.ts; the write is conditional on the state read, so a review landing in between
   * is never overwritten (the edit is re-evaluated against the new state).
   */
  async update(
    userId: string,
    dto: OrganizationPatchDto,
  ): Promise<OwnOrganizationDto> {
    if (dto.logoPhotoId) await this.checkLogo(userId, dto.logoPhotoId);
    const patch = {
      kind: dto.kind,
      name: dto.name,
      nif: dto.nif === undefined ? undefined : dto.nif || null,
    };

    for (let attempt = 1; attempt <= EDIT_ATTEMPTS; attempt += 1) {
      const current = await this.findMineOrThrow(userId);
      const next = nextVerificationState(
        current.verificationStatus,
        changedReviewFields(current, patch),
      );
      const data: Prisma.OrganizationUncheckedUpdateManyInput = {
        kind: dto.kind,
        name: dto.name,
        description: optional(dto.description),
        addressText: dto.addressText,
        phone: dto.phone === undefined ? undefined : normalizePhone(dto.phone),
        website: optional(dto.website),
        contactEmail: optional(dto.contactEmail),
        openingHours: optional(dto.openingHours),
        logoPhotoId:
          dto.logoPhotoId === undefined ? undefined : dto.logoPhotoId,
        nif: patch.nif,
        verificationStatus: next.status,
        ...(next.resubmit
          ? {
              submittedAt: new Date(),
              rejectionReason: null,
              verifiedAt: null,
              verifiedById: null,
            }
          : {}),
      };
      const updated = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.organization.updateMany({
          where: {
            id: current.id,
            verificationStatus: current.verificationStatus,
          },
          data,
        });
        if (count === 1 && dto.location) {
          await this.geo.setLocation(tx, current.id, dto.location);
        }
        return count === 1;
      });
      if (updated) return this.getMine(userId);
    }
    throw new AppError(
      ORGANIZATION_ERROR_CODES.ORG_INVALID_TRANSITION,
      HttpStatus.CONFLICT,
      'The organization changed while saving; try again',
    );
  }

  /**
   * Withdraw the request / stop being an organization: the row goes, the account is PERSONAL
   * again and the logo photo is deleted (row and objects) unless it is also used elsewhere.
   */
  async remove(userId: string): Promise<void> {
    const org = await this.findMineOrThrow(userId);
    const logo = org.logoPhotoId
      ? await this.prisma.photo.findFirst({
          where: { id: org.logoPhotoId, ownerId: userId },
          select: {
            id: true,
            variants: true,
            incomingKey: true,
            _count: {
              select: {
                avatarOf: true,
                animalPhotos: true,
                postPhotos: true,
                alertPhotos: true,
                foundReportPhotos: true,
                sightings: true,
              },
            },
          },
        })
      : null;
    // The same photo may also be the avatar or in a post: then only the link goes.
    const deleteLogo =
      logo !== null && Object.values(logo._count).every((n) => n === 0);

    await this.prisma.$transaction([
      this.prisma.organization.delete({ where: { id: org.id } }),
      this.prisma.user.update({
        where: { id: userId },
        data: { accountType: 'PERSONAL' },
      }),
      ...(deleteLogo && logo
        ? [this.prisma.photo.delete({ where: { id: logo.id } })]
        : []),
    ]);

    if (deleteLogo && logo) {
      const keys = photoObjectKeys(logo);
      try {
        if (keys.public.length)
          await this.storage.deleteObjects('public', keys.public);
        if (keys.incoming.length)
          await this.storage.deleteObjects('incoming', keys.incoming);
      } catch (err) {
        this.logger.error(
          `orphaned objects after deleting organization logo ${logo.id}: ${[...keys.public, ...keys.incoming].join(',')} — ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  // ---------- public reads ----------

  /** 404 unless public and, for a signed-in viewer, not blocked either way (decision 74). */
  async getPublic(
    slug: string,
    viewerId: string | null,
  ): Promise<PublicOrganizationDto> {
    const row = await this.findVisibleOrThrow(slug, viewerId);
    return this.toPublicDtos([row]).then((dtos) => dtos[0]!);
  }

  /** Nearest first (decision 71). */
  async nearby(
    query: NearbyOrganizationsQueryDto,
    viewerId: string | null,
  ): Promise<CursorPage<NearbyOrganizationDto>> {
    const hits = await this.geo.nearby({
      point: { lat: query.lat, lng: query.lng },
      radiusKm: query.radiusKm,
      kind: query.kind ?? null,
      hiddenUserIds: await this.blocks.hiddenUserIds(viewerId),
      cursor: decodeOrgCursor(query.cursor),
      take: query.limit + 1,
    });
    const page = hits.slice(0, query.limit);
    const rows = await this.prisma.organization.findMany({
      where: { id: { in: page.map((h) => h.id) } },
      include: orgInclude,
    });
    const dtos = new Map((await this.toPublicDtos(rows)).map((d) => [d.id, d]));
    const items = page.flatMap((hit) => {
      const dto = dtos.get(hit.id);
      return dto ? [{ ...dto, distanceKm: metresToKm1(hit.distanceM) }] : [];
    });
    const last = page[page.length - 1];
    return {
      items,
      nextCursor:
        hits.length > query.limit && last ? encodeOrgCursor(last) : null,
    };
  }

  /**
   * Public profiles of the given organizations (only those still public), mapped exactly like
   * the profile — for lists that rank organizations themselves, such as GET /places/nearby.
   */
  async publicSummariesByIds(ids: string[]): Promise<PublicOrganizationDto[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.organization.findMany({
      where: { id: { in: ids }, ...publicOrgWhere },
      include: orgInclude,
    });
    return this.toPublicDtos(rows);
  }

  /** "Animais recolhidos" in the app: the organization's OPEN found reports. */
  async foundReports(
    slug: string,
    viewerId: string | null,
    query: { cursor?: string; limit: number },
  ): Promise<CursorPage<FoundReportDto>> {
    const org = await this.findVisibleOrThrow(slug, viewerId);
    return this.found.listHeldByOrganization(org, viewerId, query);
  }

  /** The web page `/o/[slug]`: anonymous, so blocks do not apply (decision 74). */
  async publicPage(slug: string): Promise<PublicOrganizationPageDto> {
    const row = await this.findVisibleOrThrow(slug, null);
    const [organization] = await this.toPublicDtos([row]);
    if (!organization) throw orgNotFound();
    return {
      organization,
      foundReports: await this.found.publicOrgPageReports(
        row,
        ORG_PAGE_FOUND_REPORTS,
      ),
    };
  }

  // ---------- helpers ----------

  private async findMineOrThrow(userId: string): Promise<OrgRow> {
    const row = await this.prisma.organization.findUnique({
      where: { userId },
      include: orgInclude,
    });
    if (!row) throw orgNotFound();
    return row;
  }

  private async findVisibleOrThrow(
    slug: string,
    viewerId: string | null,
  ): Promise<OrgRow> {
    const row = await this.prisma.organization.findFirst({
      where: {
        publicSlug: slug,
        ...(viewerId
          ? orgVisibleWhere(await this.blocks.hiddenUserIds(viewerId))
          : publicOrgWhere),
      },
      include: orgInclude,
    });
    if (!row) throw orgNotFound();
    return row;
  }

  private async toOwnDto(row: OrgRow): Promise<OwnOrganizationDto> {
    const location = (await this.geo.readLocations([row.id])).get(row.id);
    // Always written with the row; a missing point would be a bug, not a user error.
    if (!location) throw new Error(`organization ${row.id} has no location`);
    return toOwnOrgDto(row, location, this.storage, this.webBaseUrl);
  }

  private async toPublicDtos(rows: OrgRow[]): Promise<PublicOrganizationDto[]> {
    const points = await this.geo.readLocations(rows.map((r) => r.id));
    return rows.flatMap((row) => {
      const location = points.get(row.id);
      return location ? [toPublicOrgDto(row, location, this.storage)] : [];
    });
  }

  /** Like the avatar: one of the caller's photos (404 otherwise), and READY (422). */
  private async checkLogo(userId: string, photoId: string): Promise<void> {
    const photo = await this.prisma.photo.findFirst({
      where: { id: photoId, ownerId: userId },
      select: { status: true },
    });
    if (!photo) {
      throw new AppError(
        MEDIA_ERROR_CODES.PHOTO_NOT_FOUND,
        HttpStatus.NOT_FOUND,
        'Photo not found',
      );
    }
    if (photo.status !== 'READY') {
      throw new AppError(
        MEDIA_ERROR_CODES.PHOTO_NOT_READY,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Photo not processed yet',
      );
    }
  }
}

function alreadyExists(): AppError {
  return new AppError(
    ORGANIZATION_ERROR_CODES.ORG_ALREADY_EXISTS,
    HttpStatus.CONFLICT,
    'This account already has an organization',
  );
}

/** PATCH semantics of an optional text: absent → unchanged; null or '' → cleared. */
function optional(value: string | null | undefined): string | null | undefined {
  return value === undefined ? undefined : value || null;
}
