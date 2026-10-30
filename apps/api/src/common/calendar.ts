/**
 * Calendar dates (`@db.Date` columns) ↔ `YYYY-MM-DD`. Prisma reads and writes a `date` column
 * as UTC midnight, so no time zone is involved either way. "Today" in Lisbon comes from
 * `lisbonTodayIso` (shared).
 */
export function isoDateToDb(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function dbDateToIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
