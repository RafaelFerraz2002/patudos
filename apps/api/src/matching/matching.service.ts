import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { MATCH_ERROR_CODES } from '@patudos/shared';
import { isUUID } from 'class-validator';
import { afterResponse } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { type Match, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import {
  MATCH_STRATEGIES,
  type MatchStrategy,
  type ScoredPair,
  scorePairs,
} from './match-strategy.js';
import { type MatchingHook } from './matching-hook.js';
import { MatchingGeoRepository } from './matching.geo.repository.js';

export function matchNotFound(): AppError {
  return new AppError(
    MATCH_ERROR_CODES.MATCH_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Match not found',
  );
}

/**
 * Runs every registered MatchStrategy for a new alert or found report, stores the pairs
 * in `Match` and notifies both sides of each match that did not exist before.
 */
@Injectable()
export class MatchingService implements MatchingHook {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: MatchingGeoRepository,
    private readonly blocks: BlocksService,
    private readonly notifications: NotificationsService,
    @Inject(MATCH_STRATEGIES) private readonly strategies: MatchStrategy[],
  ) {}

  /** Matches an ACTIVE alert against OPEN found reports (runs after POST /alerts). */
  async runForAlert(alertId: string): Promise<Match[]> {
    const lost = await this.geo.lostById(alertId);
    if (!lost) return [];
    const hidden = new Set(await this.blocks.hiddenUserIds(lost.ownerId));
    const pairs: ScoredPair[] = [];
    for (const strategy of this.strategies) {
      const candidates = (await strategy.candidatesForAlert(lost)).filter(
        (f) => f.reporterId !== lost.ownerId && !hidden.has(f.reporterId),
      );
      pairs.push(
        ...scorePairs(
          strategy,
          candidates.map((found) => ({ lost, found })),
        ),
      );
    }
    return this.persist(pairs);
  }

  /**
   * Matches an OPEN found report against ACTIVE alerts. Awaited by POST /found-reports so
   * the reporter sees the result at once; returns the rows, best score first.
   */
  async runForFound(foundReportId: string): Promise<Match[]> {
    const found = await this.geo.foundById(foundReportId);
    if (!found) return [];
    const hidden = new Set(await this.blocks.hiddenUserIds(found.reporterId));
    const pairs: ScoredPair[] = [];
    for (const strategy of this.strategies) {
      const candidates = (await strategy.candidatesForFound(found)).filter(
        (a) => a.ownerId !== found.reporterId && !hidden.has(a.ownerId),
      );
      pairs.push(
        ...scorePairs(
          strategy,
          candidates.map((lost) => ({ lost, found })),
        ),
      );
    }
    return this.persist(pairs);
  }

  /** Alert owner or found reporter: hides the match for both (204). Others: 404. */
  async dismiss(userId: string, matchId: string): Promise<void> {
    await this.setDismissed(userId, matchId, new Date());
  }

  async restore(userId: string, matchId: string): Promise<void> {
    await this.setDismissed(userId, matchId, null);
  }

  // ---------- helpers ----------

  /**
   * Inserts the new pairs (skipping existing ones, so concurrent runs cannot notify twice),
   * refreshes score and reasons of the existing ones (keeping `dismissedAt`), then notifies
   * both sides of the created ones after the response.
   */
  private async persist(pairs: ScoredPair[]): Promise<Match[]> {
    if (pairs.length === 0) return [];
    const created = await this.prisma.match.createManyAndReturn({
      data: pairs.map((p) => ({
        alertId: p.alertId,
        foundReportId: p.foundReportId,
        strategy: p.strategy,
        score: p.result.score,
        reasons: p.result.reasons as unknown as Prisma.InputJsonArray,
      })),
      skipDuplicates: true,
    });
    const key = (m: {
      alertId: string;
      foundReportId: string;
      strategy: string;
    }) => `${m.alertId}|${m.foundReportId}|${m.strategy}`;
    const createdKeys = new Set(created.map(key));

    const existing = pairs.filter((p) => !createdKeys.has(key(p)));
    if (existing.length > 0) {
      await this.prisma.$transaction(
        existing.map((p) =>
          this.prisma.match.update({
            where: {
              alertId_foundReportId_strategy: {
                alertId: p.alertId,
                foundReportId: p.foundReportId,
                strategy: p.strategy,
              },
            },
            data: {
              score: p.result.score,
              reasons: p.result.reasons as unknown as Prisma.InputJsonArray,
            },
          }),
        ),
      );
    }

    const rows = await this.prisma.match.findMany({
      where: {
        OR: pairs.map((p) => ({
          alertId: p.alertId,
          foundReportId: p.foundReportId,
          strategy: p.strategy,
        })),
      },
      orderBy: [{ score: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });

    const pairByKey = new Map(pairs.map((p) => [key(p), p]));
    const fresh = created.flatMap((m) => {
      const pair = pairByKey.get(key(m));
      return pair ? [{ match: m, pair }] : [];
    });
    if (fresh.length > 0) {
      afterResponse('match-created', () =>
        Promise.all(
          fresh.flatMap(({ match, pair }) => {
            const payload = {
              matchId: match.id,
              alertId: pair.alertId,
              foundReportId: pair.foundReportId,
              score: pair.result.score,
              animalName: pair.animalName,
            };
            // Each side gets its own `side` so the tap opens a screen it may see.
            return [
              this.notifications.notifyUser(pair.ownerId, 'MATCH', {
                ...payload,
                side: 'ALERT',
              }),
              this.notifications.notifyUser(pair.reporterId, 'MATCH', {
                ...payload,
                side: 'FOUND',
              }),
            ];
          }),
        ),
      );
    }
    return rows;
  }

  private async setDismissed(
    userId: string,
    matchId: string,
    dismissedAt: Date | null,
  ): Promise<void> {
    if (!isUUID(matchId)) throw matchNotFound();
    const { count } = await this.prisma.match.updateMany({
      where: {
        id: matchId,
        OR: [
          { alert: { ownerId: userId } },
          { foundReport: { reporterId: userId } },
        ],
      },
      data: { dismissedAt },
    });
    if (count === 0) throw matchNotFound();
  }
}
