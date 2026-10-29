import { Injectable } from '@nestjs/common';
import { type CursorPage } from '@patudos/shared';
import { AlertsService } from '../alerts/alerts.service.js';
import { FoundService } from '../found/found.service.js';
import { type Match, type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type MatchDto, type MatchesQueryDto } from './dto/match.dto.js';
import {
  decodeMatchCursor,
  encodeMatchCursor,
  matchCursorWhere,
  matchOrderBy,
} from './match-cursor.js';
import { toMatchDto } from './match.mapper.js';

/**
 * Reads of matches with their embedded counterpart. Lives in FoundModule (not
 * MatchingModule) because it needs both AlertsService and FoundService.
 */
@Injectable()
export class MatchesQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly found: FoundService,
  ) {}

  /**
   * The owner's matches for one alert, each embedding the found report (404 otherwise). Both
   * lists put the most likely first: (score DESC, createdAt DESC, id DESC).
   */
  async listForAlert(
    alertId: string,
    viewerId: string,
    query: MatchesQueryDto,
  ): Promise<CursorPage<MatchDto>> {
    await this.alerts.findOwnOrThrow(alertId, viewerId);
    // Same rule as GET /found-reports/:id: resolved or blocked reports drop out.
    const rows = await this.findPage(
      { alertId, foundReport: await this.found.visibleFor(viewerId) },
      query,
    );
    return this.page(rows, query.limit, (slice) =>
      this.embedFound(slice, viewerId),
    );
  }

  /** The reporter's matches for one found report, each embedding the alert (404 otherwise). */
  async listForFound(
    foundReportId: string,
    viewerId: string,
    query: MatchesQueryDto,
  ): Promise<CursorPage<MatchDto>> {
    await this.found.findOwnOrThrow(foundReportId, viewerId);
    const rows = await this.findPage(
      { foundReportId, alert: await this.alerts.visibleFor(viewerId) },
      query,
    );
    return this.page(rows, query.limit, (slice) =>
      this.embedAlert(slice, viewerId),
    );
  }

  /** Match rows (as returned by MatchingService) with the alert embedded, same order. */
  async withAlerts(rows: Match[], viewerId: string): Promise<MatchDto[]> {
    return this.embedAlert(rows, viewerId);
  }

  // ---------- helpers ----------

  private findPage(
    where: Prisma.MatchWhereInput,
    query: MatchesQueryDto,
  ): Promise<Match[]> {
    return this.prisma.match.findMany({
      where: {
        ...where,
        ...(query.includeDismissed ? {} : { dismissedAt: null }),
        ...matchCursorWhere(decodeMatchCursor(query.cursor)),
      },
      orderBy: [...matchOrderBy],
      take: query.limit + 1,
    });
  }

  private async page(
    rows: Match[],
    limit: number,
    embed: (slice: Match[]) => Promise<MatchDto[]>,
  ): Promise<CursorPage<MatchDto>> {
    const slice = rows.slice(0, limit);
    const dtos = await embed(slice);
    const byId = new Map(dtos.map((d) => [d.id, d]));
    const last = slice.at(-1);
    return {
      items: slice
        .map((row) => byId.get(row.id))
        .filter((d): d is MatchDto => d !== undefined),
      // The keyset of the last row read, even when its counterpart was filtered out.
      nextCursor: rows.length > limit && last ? encodeMatchCursor(last) : null,
    };
  }

  /** Rows whose alert the viewer can no longer see (alert-visibility.ts) are dropped. */
  private async embedAlert(
    rows: Match[],
    viewerId: string,
  ): Promise<MatchDto[]> {
    if (rows.length === 0) return [];
    const alertRows = await this.prisma.lostAlert.findMany({
      where: {
        id: { in: [...new Set(rows.map((r) => r.alertId))] },
        ...(await this.alerts.visibleFor(viewerId)),
      },
      include: this.alerts.include,
    });
    const dtos = await this.alerts.toDtos(alertRows, viewerId);
    const byId = new Map(dtos.map((d) => [d.id, d]));
    return rows.flatMap((row) => {
      const alert = byId.get(row.alertId);
      return alert ? [toMatchDto(row, { alert })] : [];
    });
  }

  /** Rows whose report the viewer can no longer see (found-visibility.ts) are dropped. */
  private async embedFound(
    rows: Match[],
    viewerId: string,
  ): Promise<MatchDto[]> {
    if (rows.length === 0) return [];
    const reportRows = await this.prisma.foundReport.findMany({
      where: {
        id: { in: [...new Set(rows.map((r) => r.foundReportId))] },
        ...(await this.found.visibleFor(viewerId)),
      },
      include: this.found.include,
    });
    const dtos = await this.found.toDtos(reportRows, viewerId);
    const byId = new Map(dtos.map((d) => [d.id, d]));
    return rows.flatMap((row) => {
      const foundReport = byId.get(row.foundReportId);
      return foundReport ? [toMatchDto(row, { foundReport })] : [];
    });
  }
}
