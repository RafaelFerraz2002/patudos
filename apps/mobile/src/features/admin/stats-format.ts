/**
 * Number formatting of the admin statistics screen (decision 199). `null` means "no data" (the API
 * never sends 0 for that) and stays `null`: the screen shows "—" read as "sem dados".
 */

function format(value: number, locale: string, options: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return String(value);
  }
}

/** "12 345" (pt-PT) / "12,345" (en). */
export const formatCount = (value: number, locale: string): string => format(value, locale, {});

/** 0.6 → "60%": a whole percentage, in the locale's pattern (CLDR pt-PT has no space either). */
export function formatRate(rate: number | null, locale: string): string | null {
  if (rate === null) return null;
  return format(rate, locale, { style: 'percent', maximumFractionDigits: 0 });
}

/** "1,2" (pt-PT) / "1.2" (en): at most one decimal. */
export function formatDecimal(value: number | null, locale: string): string | null {
  if (value === null) return null;
  return format(value, locale, { maximumFractionDigits: 1 });
}

export interface Duration {
  unit: 'hours' | 'days';
  /** Formatted number, one decimal at most. */
  value: string;
}

/** Up to 48 h in hours ("18,5"), then in days ("2,1"); the unit's words come from i18n. */
export function formatDuration(hours: number | null, locale: string): Duration | null {
  if (hours === null) return null;
  if (hours <= 48) return { unit: 'hours', value: formatDecimal(hours, locale)! };
  return { unit: 'days', value: formatDecimal(hours / 24, locale)! };
}
