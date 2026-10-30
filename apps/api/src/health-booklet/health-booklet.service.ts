import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  COMMON_ERROR_CODES,
  HEALTH_ERROR_CODES,
  HEALTH_MAX_ENTRIES_PER_ANIMAL,
  type HealthEntryInput,
  type HealthEntryIssue,
  healthEntryIssues,
  healthSeriesKey,
  lisbonTodayIso,
  type ValidationIssue,
} from '@patudos/shared';
import { isUUID } from 'class-validator';
import { AnimalsService } from '../animals/animals.service.js';
import { dbDateToIso, isoDateToDb } from '../common/calendar.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { AppError } from '../common/errors/app-error.js';
import { toPhotoDto } from '../media/photo.mapper.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  type CreateHealthEntryDto,
  type HealthEntriesQueryDto,
  type HealthEntryDto,
  type HealthEntryPageDto,
  type UpcomingHealthItemDto,
  type UpcomingHealthPageDto,
  type UpcomingHealthQueryDto,
  type UpdateHealthEntryDto,
} from './dto/health-booklet.dto.js';
import { HealthBookletRepository } from './health-booklet.repository.js';
import {
  decodeHealthCursor,
  decodeHistoryCursor,
  encodeHealthCursor,
  encodeHistoryCursor,
} from './health-cursor.js';
import { toHealthEntryDto } from './health-entry.mapper.js';

/** Same shape as the ValidationPipe's 422: one `{ field, constraints }` per field. */
function validationError(issues: HealthEntryIssue[]): AppError {
  const byField = new Map<string, string[]>();
  for (const i of issues) {
    byField.set(i.field, [...(byField.get(i.field) ?? []), i.constraint]);
  }
  const details: ValidationIssue[] = [...byField].map(
    ([field, constraints]) => ({ field, constraints }),
  );
  return new AppError(
    COMMON_ERROR_CODES.VALIDATION_ERROR,
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Validation failed',
    details,
  );
}

const entryNotFound = () =>
  new AppError(
    HEALTH_ERROR_CODES.HEALTH_ENTRY_NOT_FOUND,
    HttpStatus.NOT_FOUND,
    'Health entry not found',
  );

/**
 * The owner's health booklet. Every method starts with the ownership check: anyone else gets
 * 404 ANIMAL_NOT_FOUND, never a hint that the animal or its entries exist (H2).
 */
@Injectable()
export class HealthBookletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly animals: AnimalsService,
    private readonly repo: HealthBookletRepository,
    private readonly storage: StorageService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private today(): string {
    return lisbonTodayIso(this.clock.now());
  }

  async list(
    userId: string,
    animalId: string,
    query: HealthEntriesQueryDto,
  ): Promise<HealthEntryPageDto> {
    await this.animals.assertOwned(animalId, userId);
    const cursor = decodeHistoryCursor(query.cursor);
    const day = cursor ? isoDateToDb(cursor.day) : null;
    const rows = await this.prisma.healthEntry.findMany({
      where: {
        animalId,
        ...(query.type?.length ? { type: { in: query.type } } : {}),
        ...(cursor && day
          ? {
              OR: [
                { date: { lt: day } },
                { date: day, createdAt: { lt: cursor.at } },
                { date: day, createdAt: cursor.at, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      // Same day: the one written last first, the order that decides "pending" (decision 177).
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const pending = await this.repo.pendingIds(
      animalId,
      page.filter((r) => r.nextDueAt).map((r) => r.id),
    );
    const last = page[page.length - 1];
    return {
      items: page.map((r) => toHealthEntryDto(r, pending.has(r.id))),
      nextCursor:
        rows.length > query.limit && last
          ? encodeHistoryCursor({
              day: dbDateToIso(last.date),
              at: last.createdAt,
              id: last.id,
            })
          : null,
    };
  }

  async get(
    userId: string,
    animalId: string,
    entryId: string,
  ): Promise<HealthEntryDto> {
    await this.animals.assertOwned(animalId, userId);
    return this.toDto(await this.findEntry(animalId, entryId));
  }

  async create(
    userId: string,
    animalId: string,
    dto: CreateHealthEntryDto,
  ): Promise<HealthEntryDto> {
    await this.animals.assertOwned(animalId, userId);
    const entry: HealthEntryInput = {
      type: dto.type,
      date: dto.date,
      title: dto.title ?? null,
      weightKg: dto.weightKg ?? null,
      notes: dto.notes ?? null,
      nextDueAt: dto.nextDueAt ?? null,
    };
    this.validate(entry);
    const count = await this.prisma.healthEntry.count({ where: { animalId } });
    if (count >= HEALTH_MAX_ENTRIES_PER_ANIMAL) {
      throw new AppError(
        HEALTH_ERROR_CODES.HEALTH_ENTRY_LIMIT,
        HttpStatus.UNPROCESSABLE_ENTITY,
        `An animal has at most ${HEALTH_MAX_ENTRIES_PER_ANIMAL} health entries`,
      );
    }
    const row = await this.prisma.healthEntry.create({
      data: { animalId, ...this.columns(entry) },
    });
    return this.toDto(row);
  }

  /** Validates the merged entry; the type never changes (decision 145). */
  async update(
    userId: string,
    animalId: string,
    entryId: string,
    dto: UpdateHealthEntryDto,
  ): Promise<HealthEntryDto> {
    await this.animals.assertOwned(animalId, userId);
    const row = await this.findEntry(animalId, entryId);
    const pick = <K extends keyof UpdateHealthEntryDto>(
      key: K,
      current: UpdateHealthEntryDto[K],
    ) => (dto[key] === undefined ? current : dto[key]);
    const entry: HealthEntryInput = {
      type: row.type,
      date: pick('date', dbDateToIso(row.date)) ?? dbDateToIso(row.date),
      title: pick('title', row.title),
      weightKg: pick(
        'weightKg',
        row.weightKg === null ? null : row.weightKg.toNumber(),
      ),
      notes: pick('notes', row.notes),
      nextDueAt: pick(
        'nextDueAt',
        row.nextDueAt ? dbDateToIso(row.nextDueAt) : null,
      ),
    };
    this.validate(entry);
    const updated = await this.prisma.healthEntry.update({
      where: { id: row.id },
      data: this.columns(entry),
    });
    return this.toDto(updated);
  }

  async remove(
    userId: string,
    animalId: string,
    entryId: string,
  ): Promise<void> {
    await this.animals.assertOwned(animalId, userId);
    const row = await this.findEntry(animalId, entryId);
    await this.prisma.healthEntry.delete({ where: { id: row.id } });
  }

  async upcoming(
    userId: string,
    query: UpcomingHealthQueryDto,
  ): Promise<UpcomingHealthPageDto> {
    if (query.animalId !== undefined) {
      await this.animals.assertOwned(query.animalId, userId);
    }
    const hits = await this.repo.upcomingIds({
      ownerId: userId,
      animalId: query.animalId,
      cursor: decodeHealthCursor(query.cursor),
      take: query.limit + 1,
    });
    const page = hits.slice(0, query.limit);
    const rows = await this.prisma.healthEntry.findMany({
      where: { id: { in: page.map((h) => h.id) } },
      include: {
        animal: {
          select: {
            id: true,
            name: true,
            species: true,
            photos: {
              take: 1,
              orderBy: { position: 'asc' },
              select: {
                photo: { select: { id: true, status: true, variants: true } },
              },
            },
          },
        },
      },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const items = page.flatMap((h): UpcomingHealthItemDto[] => {
      const r = byId.get(h.id);
      if (!r) return [];
      const photo = r.animal.photos[0]?.photo;
      return [
        {
          ...toHealthEntryDto(r, true),
          animal: {
            id: r.animal.id,
            name: r.animal.name,
            species: r.animal.species,
            photo: photo ? toPhotoDto(photo, this.storage) : null,
          },
        },
      ];
    });
    const last = page[page.length - 1];
    return {
      items,
      nextCursor:
        hits.length > query.limit && last
          ? encodeHealthCursor({
              day: dbDateToIso(last.nextDueAt),
              id: last.id,
            })
          : null,
    };
  }

  // ---------- helpers ----------

  private validate(entry: HealthEntryInput): void {
    const issues = healthEntryIssues(entry, this.today());
    if (issues.length) throw validationError(issues);
  }

  private columns(entry: HealthEntryInput) {
    return {
      type: entry.type,
      date: isoDateToDb(entry.date),
      title: entry.title ?? null,
      seriesKey: healthSeriesKey(entry.type, entry.title),
      weightKg: entry.weightKg ?? null,
      notes: entry.notes ?? null,
      nextDueAt: entry.nextDueAt ? isoDateToDb(entry.nextDueAt) : null,
    };
  }

  /** An entry of this animal; another animal's id (even the same owner's) is 404 too. */
  private async findEntry(animalId: string, entryId: string) {
    const row = isUUID(entryId)
      ? await this.prisma.healthEntry.findFirst({
          where: { id: entryId, animalId },
        })
      : null;
    if (!row) throw entryNotFound();
    return row;
  }

  private async toDto(
    row: Parameters<typeof toHealthEntryDto>[0],
  ): Promise<HealthEntryDto> {
    const pending = row.nextDueAt
      ? (await this.repo.pendingIds(row.animalId, [row.id])).has(row.id)
      : false;
    return toHealthEntryDto(row, pending);
  }
}
