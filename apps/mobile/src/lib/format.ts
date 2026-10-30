import { localTodayIso } from '@patudos/shared';

/** "1,2" (locale decimal separator, at most one decimal, never negative). */
export function formatKm(km: number, locale: string): string {
  const value = Math.max(0, Math.round(km * 10) / 10);
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  } catch {
    return String(value);
  }
}

// Calendar days (`YYYY-MM-DD`) travel as strings. They become a `Date` only for the system picker
// and for formatting, always at local midnight: `new Date('YYYY-MM-DD')` is UTC midnight, which
// is still the day before west of Greenwich.

/** `YYYY-MM-DD` → local midnight of that day. */
export function isoToLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** The local calendar day of `date` as `YYYY-MM-DD` (the shared `localTodayIso`). */
export const localDateToIso = (date: Date): string => localTodayIso(date);

/** "13/11/2026" (pt-PT) / "Nov 13, 2026" (en). */
export function formatCalendarDate(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(isoToLocalDate(iso));
  } catch {
    return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  }
}

/** "12,4" (pt-PT) / "12.4" (en): at most two decimals. */
export function formatWeight(kg: number, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(kg);
  } catch {
    return String(kg);
  }
}
