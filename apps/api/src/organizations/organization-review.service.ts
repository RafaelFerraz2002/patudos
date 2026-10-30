import { ConfigService } from '@nestjs/config';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  COMMON_ERROR_CODES,
  type CursorPage,
  ORGANIZATION_ERROR_CODES,
} from '@patudos/shared';
import { afterResponse } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { type Env } from '../config/env.js';
import {
  cursorOrderBy,
  cursorWhere,
  decodeCursor,
  encodeCursor,
} from '../common/pagination/cursor.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  type AdminOrganizationActionDto,
  type AdminOrganizationDto,
  type AdminOrganizationsQueryDto,
} from './dto/organization.dto.js';
import { reviewTransition } from './org-state.js';
import {
  orgInclude,
  type OrgRow,
  toAdminOrgDto,
} from './organization.mapper.js';
import { OrganizationsGeoRepository } from './organizations.geo.repository.js';
import { orgNotFound } from './organizations.service.js';

/**
 * The admin queue (`/admin/organizations`, role ADMIN). Approving, rejecting and revoking
 * notify the requester (ORG_VERIFICATION, inbox + push after the response). An admin never
 * reviews their own organization (decision 73).
 */
@Injectable()
export class OrganizationReviewService {
  private readonly webBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly geo: OrganizationsGeoRepository,
    config: ConfigService<Env, true>,
  ) {
    this.webBaseUrl = config.get('WEB_BASE_URL', { infer: true });
  }

  /** Organizations with `status` (default PENDING), newest first. */
  async list(
    query: AdminOrganizationsQueryDto,
  ): Promise<CursorPage<AdminOrganizationDto>> {
    const rows = await this.prisma.organization.findMany({
      where: {
        verificationStatus: query.status,
        ...cursorWhere(decodeCursor(query.cursor)),
      },
      orderBy: [...cursorOrderBy],
      take: query.limit + 1,
      include: orgInclude,
    });
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const items = await this.toDtos(page);
    const last = page[page.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last) : null,
    };
  }

  async get(id: string): Promise<AdminOrganizationDto> {
    const [dto] = await this.toDtos([await this.findOrThrow(id)]);
    if (!dto) throw orgNotFound();
    return dto;
  }

  /**
   * APPROVE (PENDING → VERIFIED) or REJECT with a reason (PENDING → REJECTED, or revoking a
   * VERIFIED one). 409 ORG_INVALID_TRANSITION when the action does not fit the current state,
   * also when the state changed under us (conditional write).
   */
  async review(
    adminId: string,
    id: string,
    dto: AdminOrganizationActionDto,
  ): Promise<AdminOrganizationDto> {
    const org = await this.findOrThrow(id);
    if (org.userId === adminId) {
      throw new AppError(
        COMMON_ERROR_CODES.FORBIDDEN,
        HttpStatus.FORBIDDEN,
        'Admins cannot review their own organization',
      );
    }
    const status = reviewTransition(org.verificationStatus, dto.action);
    if (!status) throw invalidTransition(org.verificationStatus, dto.action);

    // Approving is bound to the version the admin reviewed: an owner edit in between (any
    // field, location included) bumps updatedAt and must be reviewed first (decision 96).
    // Rejecting only removes trust, so an edit never blocks it.
    const bound = status === 'VERIFIED';
    if (bound && !sameInstant(org.updatedAt, dto.expectedUpdatedAt)) {
      throw changedSinceReview();
    }
    const reason = status === 'REJECTED' ? (dto.reason ?? null) : null;
    const now = new Date();
    const { count } = await this.prisma.organization.updateMany({
      where: {
        id,
        verificationStatus: org.verificationStatus,
        ...(bound ? { updatedAt: org.updatedAt } : {}),
      },
      data:
        status === 'VERIFIED'
          ? {
              verificationStatus: status,
              verifiedAt: now,
              verifiedById: adminId,
              rejectionReason: null,
            }
          : {
              verificationStatus: status,
              verifiedAt: null,
              verifiedById: null,
              rejectionReason: reason,
            },
    });
    if (count === 0) {
      const latest = await this.findOrThrow(id);
      throw latest.verificationStatus === org.verificationStatus
        ? changedSinceReview()
        : invalidTransition(org.verificationStatus, dto.action);
    }

    afterResponse('org-verification', () =>
      this.notifications.notifyUser(org.userId, 'ORG_VERIFICATION', {
        organizationId: org.id,
        name: org.name,
        status,
        reason,
        // Revoking a VERIFIED organization reads differently from rejecting a request.
        revoked: status === 'REJECTED' && org.verificationStatus === 'VERIFIED',
      }),
    );
    return this.get(id);
  }

  private async findOrThrow(id: string): Promise<OrgRow> {
    const row = await this.prisma.organization.findUnique({
      where: { id },
      include: orgInclude,
    });
    if (!row) throw orgNotFound();
    return row;
  }

  private async toDtos(rows: OrgRow[]): Promise<AdminOrganizationDto[]> {
    const points = await this.geo.readLocations(rows.map((r) => r.id));
    return rows.flatMap((row) => {
      const location = points.get(row.id);
      return location
        ? [toAdminOrgDto(row, location, this.storage, this.webBaseUrl)]
        : [];
    });
  }
}

function sameInstant(a: Date, iso: string | undefined): boolean {
  return iso !== undefined && new Date(iso).getTime() === a.getTime();
}

function changedSinceReview(): AppError {
  return new AppError(
    ORGANIZATION_ERROR_CODES.ORG_CHANGED,
    HttpStatus.CONFLICT,
    'The request changed since it was loaded; review it again',
  );
}

function invalidTransition(from: string, action: string): AppError {
  return new AppError(
    ORGANIZATION_ERROR_CODES.ORG_INVALID_TRANSITION,
    HttpStatus.CONFLICT,
    `Cannot ${action.toLowerCase()} an organization that is ${from}`,
  );
}
