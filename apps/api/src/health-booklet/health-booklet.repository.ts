import { Injectable } from '@nestjs/common';
import {
  HEALTH_EARLY_REMINDER_DAYS,
  HEALTH_REMINDER_CATCHUP_DAYS,
  type HealthEntryType,
  type HealthReminderMilestone,
} from '@patudos/shared';
import { dbDateToIso } from '../common/calendar.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type HealthCursorKey } from './health-cursor.js';

type Db = Prisma.TransactionClient | PrismaService;

/** One (entry, milestone) the daily run should remind, with what the payload and push need. */
export interface DueReminderRow {
  entryId: string;
  animalId: string;
  animalName: string;
  ownerId: string;
  type: Exclude<HealthEntryType, 'WEIGHT'>;
  title: string;
  /** The entry's nextDueAt (`YYYY-MM-DD`). */
  dueOn: string;
  milestone: HealthReminderMilestone;
}

/**
 * The latest entry of every series `(animalId, type, seriesKey)` among `where`'s entries
 * (decision 144): only it can be pending. Ties on the same day: the one written last.
 * `where` may use `e` (entry), `a` (animal) and `u` (owner).
 */
function latestInSeries(where: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT DISTINCT ON (e."animalId", e.type, e."seriesKey") e.id, e."nextDueAt"
    FROM "HealthEntry" e
    JOIN "Animal" a ON a.id = e."animalId"
    JOIN "User" u ON u.id = a."ownerId"
    WHERE ${where}
    ORDER BY e."animalId", e.type, e."seriesKey", e.date DESC, e."createdAt" DESC, e.id DESC`;
}

/**
 * Every hand-written query of the health booklet ("pending" is defined only here), parameterised
 * with Prisma.sql. Callers have already checked that the caller owns the animal.
 */
@Injectable()
export class HealthBookletRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Of `ids` (entries of `animalId`), the ones that are pending. */
  async pendingIds(animalId: string, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      WITH latest AS (${latestInSeries(Prisma.sql`e."animalId" = ${animalId}::uuid`)})
      SELECT id FROM latest
      WHERE "nextDueAt" IS NOT NULL AND id = ANY(${ids}::uuid[])`;
    return new Set(rows.map((r) => r.id));
  }

  /** Pending entries of the owner's animals (or one of them): (nextDueAt ASC, id ASC) keyset. */
  async upcomingIds(input: {
    ownerId: string;
    animalId?: string;
    cursor: HealthCursorKey | null;
    take: number;
  }): Promise<{ id: string; nextDueAt: Date }[]> {
    const where = input.animalId
      ? Prisma.sql`a."ownerId" = ${input.ownerId}::uuid AND e."animalId" = ${input.animalId}::uuid`
      : Prisma.sql`a."ownerId" = ${input.ownerId}::uuid`;
    const after = input.cursor
      ? Prisma.sql`AND ("nextDueAt", id) > (${input.cursor.day}::date, ${input.cursor.id}::uuid)`
      : Prisma.empty;
    return this.prisma.$queryRaw<{ id: string; nextDueAt: Date }[]>`
      WITH latest AS (${latestInSeries(where)})
      SELECT id, "nextDueAt" FROM latest
      WHERE "nextDueAt" IS NOT NULL ${after}
      ORDER BY "nextDueAt" ASC, id ASC
      LIMIT ${input.take}`;
  }

  /**
   * Milestones to remind on `todayIso` (Lisbon) — the rule of `reminderMilestones` (shared):
   * DUE when nextDueAt is today or yesterday, EARLY when nextDueAt − 7 is, and not yet sent for
   * this nextDueAt (the marks). Only pending entries of ACTIVE owners with reminders on. Sorted
   * by animal, then DUE first, then nextDueAt, then id.
   */
  async dueForReminders(todayIso: string): Promise<DueReminderRow[]> {
    const today = Prisma.sql`${todayIso}::date`;
    const catchup = HEALTH_REMINDER_CATCHUP_DAYS;
    const early = HEALTH_EARLY_REMINDER_DAYS;
    const rows = await this.prisma.$queryRaw<
      (Omit<DueReminderRow, 'dueOn'> & { dueOn: Date })[]
    >`
      WITH latest AS (${latestInSeries(Prisma.sql`u.status = 'ACTIVE' AND u."healthReminders" = true`)}),
      due AS (
        SELECT e.id, e."animalId", e.type, e.title, e."nextDueAt",
          CASE
            WHEN e."nextDueAt" BETWEEN ${today} - ${catchup}::int AND ${today}
              AND e."dueRemindedFor" IS DISTINCT FROM e."nextDueAt" THEN 'DUE'
            WHEN e."nextDueAt" - ${early}::int BETWEEN ${today} - ${catchup}::int AND ${today}
              AND e."earlyRemindedFor" IS DISTINCT FROM e."nextDueAt" THEN 'EARLY'
          END AS milestone
        FROM "HealthEntry" e
        JOIN latest l ON l.id = e.id
        WHERE e."nextDueAt" IS NOT NULL
      )
      SELECT due.id AS "entryId", due."animalId", a.name AS "animalName", a."ownerId",
        due.type::text AS type, due.title, due."nextDueAt" AS "dueOn", due.milestone
      FROM due JOIN "Animal" a ON a.id = due."animalId"
      WHERE due.milestone IS NOT NULL
      ORDER BY due."animalId", (due.milestone = 'DUE') DESC, due."nextDueAt" ASC, due.id ASC`;
    return rows.map((r) => ({ ...r, dueOn: dbDateToIso(r.dueOn) }));
  }

  /**
   * Claims (animal, day) for this run: false when another run or instance already did
   * (the unique index makes it race-free).
   */
  async claimDay(
    db: Db,
    animalId: string,
    todayIso: string,
  ): Promise<string | null> {
    const rows = await db.$queryRaw<{ id: string }[]>`
      INSERT INTO "HealthReminderLog" (id, "animalId", day, "createdAt")
      VALUES (gen_random_uuid(), ${animalId}::uuid, ${todayIso}::date, now())
      ON CONFLICT ("animalId", day) DO NOTHING
      RETURNING id`;
    return rows[0]?.id ?? null;
  }

  /** Stamps the marks of the reminded milestones (= the entry's current nextDueAt). */
  async markReminded(
    db: Db,
    rows: Pick<DueReminderRow, 'entryId' | 'milestone'>[],
  ): Promise<void> {
    const ids = (m: HealthReminderMilestone) =>
      rows.filter((r) => r.milestone === m).map((r) => r.entryId);
    const due = ids('DUE');
    const early = ids('EARLY');
    if (due.length) {
      await db.$executeRaw`
        UPDATE "HealthEntry" SET "dueRemindedFor" = "nextDueAt"
        WHERE id = ANY(${due}::uuid[])`;
    }
    if (early.length) {
      await db.$executeRaw`
        UPDATE "HealthEntry" SET "earlyRemindedFor" = "nextDueAt"
        WHERE id = ANY(${early}::uuid[])`;
    }
  }

  async attachNotification(
    db: Db,
    logId: string,
    notificationId: string,
  ): Promise<void> {
    await db.healthReminderLog.update({
      where: { id: logId },
      data: { notificationId },
    });
  }

  /** Drops claims older than `days` before `todayIso`: they only matter for today's run. */
  async pruneLogs(todayIso: string, days: number): Promise<number> {
    return this.prisma.$executeRaw`
      DELETE FROM "HealthReminderLog" WHERE day < ${todayIso}::date - ${days}::int`;
  }
}
