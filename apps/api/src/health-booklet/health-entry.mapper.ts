import { dbDateToIso } from '../common/calendar.js';
import { type HealthEntry as HealthEntryRow } from '../generated/prisma/client.js';
import { type HealthEntryDto } from './dto/health-booklet.dto.js';

/** The owner's view of an entry. Never the row itself: `seriesKey` and the reminder marks stay inside. */
export function toHealthEntryDto(
  row: Pick<
    HealthEntryRow,
    | 'id'
    | 'animalId'
    | 'type'
    | 'date'
    | 'title'
    | 'weightKg'
    | 'notes'
    | 'nextDueAt'
    | 'createdAt'
    | 'updatedAt'
  >,
  pending: boolean,
): HealthEntryDto {
  return {
    id: row.id,
    animalId: row.animalId,
    type: row.type,
    date: dbDateToIso(row.date),
    title: row.title,
    weightKg: row.weightKg === null ? null : Number(row.weightKg.toFixed(2)),
    notes: row.notes,
    nextDueAt: row.nextDueAt ? dbDateToIso(row.nextDueAt) : null,
    pending,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
