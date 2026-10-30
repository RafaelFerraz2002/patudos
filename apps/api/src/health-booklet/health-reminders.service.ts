import { Injectable, Logger } from '@nestjs/common';
import {
  HEALTH_REMINDER_MAX_ITEMS,
  type HealthReminderPayload,
} from '@patudos/shared';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type DueReminderRow,
  HealthBookletRepository,
} from './health-booklet.repository.js';

/** Claims (HealthReminderLog) older than this are dropped at the end of each run. */
export const HEALTH_REMINDER_LOG_RETENTION_DAYS = 30;

export interface HealthReminderRunResult {
  /** Animals with something due when the run started. */
  animals: number;
  /** HEALTH_REMINDER rows written. */
  notifications: number;
  /** Of those, pushed to at least one device. */
  pushed: number;
  /** Animals another run or instance had already reminded today. */
  skippedLogged: number;
}

const milestoneRank = (r: DueReminderRow) => (r.milestone === 'DUE' ? 0 : 1);

/**
 * Daily health reminders (decisions 146–149): at most one notification per animal per day,
 * listing every milestone that falls today or yesterday (DUE first). Idempotent across restarts
 * and instances: per animal, one transaction re-reads what is due for it now (pushes of earlier
 * animals may have taken a while: an edit, "Registar como feito" or reminders turned off in the
 * meantime count — decision 176), claims (animal, day) in HealthReminderLog — a unique index —,
 * stamps the entries' marks and stores the notification; the push goes after the COMMIT.
 */
@Injectable()
export class HealthRemindersService {
  private readonly logger = new Logger(HealthRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: HealthBookletRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async runForDay(todayIso: string): Promise<HealthReminderRunResult> {
    // Which animals to visit, in order; what each one gets is re-read in its own transaction.
    const animalIds = new Set(
      (await this.repo.dueForReminders(todayIso)).map((r) => r.animalId),
    );
    const result: HealthReminderRunResult = {
      animals: animalIds.size,
      notifications: 0,
      pushed: 0,
      skippedLogged: 0,
    };

    for (const animalId of animalIds) {
      try {
        const stored = await this.prisma.$transaction(async (tx) => {
          const fresh = await this.repo.dueForReminders(todayIso, {
            db: tx,
            animalId,
          });
          if (fresh.length === 0) return 'nothing' as const;
          // Stable: keeps the repository's (nextDueAt, id) order within each milestone.
          const rows = [...fresh].sort(
            (a, b) => milestoneRank(a) - milestoneRank(b),
          );
          const logId = await this.repo.claimDay(tx, animalId, todayIso);
          if (!logId) return null;
          await this.repo.markReminded(tx, rows);
          const notification = await this.notifications.store(
            tx,
            rows[0]!.ownerId,
            'HEALTH_REMINDER',
            { ...this.payload(rows) },
          );
          await this.repo.attachNotification(tx, logId, notification.id);
          return notification;
        });
        if (stored === 'nothing') continue;
        if (!stored) {
          result.skippedLogged += 1;
          continue;
        }
        result.notifications += 1;
        result.pushed += await this.notifications.pushStored([stored], {
          todayIso,
        });
      } catch (err) {
        this.logger.error(
          `health reminders ${todayIso}: animal ${animalId} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    await this.repo.pruneLogs(todayIso, HEALTH_REMINDER_LOG_RETENTION_DAYS);
    this.logger.log(
      `health reminders ${todayIso}: ${result.animals} animals, ${result.pushed} pushed, ${result.skippedLogged} already done`,
    );
    return result;
  }

  private payload(rows: DueReminderRow[]): HealthReminderPayload {
    return {
      animalId: rows[0]!.animalId,
      animalName: rows[0]!.animalName,
      items: rows.slice(0, HEALTH_REMINDER_MAX_ITEMS).map((r) => ({
        entryId: r.entryId,
        type: r.type,
        title: r.title,
        dueOn: r.dueOn,
        milestone: r.milestone,
      })),
      moreCount: Math.max(0, rows.length - HEALTH_REMINDER_MAX_ITEMS),
    };
  }
}
