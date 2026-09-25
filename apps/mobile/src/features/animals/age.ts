import { type BirthPrecision } from './form-mapping';

export type Age = { unit: 'years' | 'months'; count: number } | null;

/**
 * Approximate age from an ISO birth date and how precise it is.
 * - YEAR precision assumes mid-year (June), MONTH assumes mid-month, DAY is exact.
 * - Under a year → months (at least 1); otherwise whole years.
 * - Unknown or future dates → null.
 */
export function computeAge(
  birthDate: string | null | undefined,
  precision: BirthPrecision | null | undefined,
  now: Date = new Date(),
): Age {
  if (!birthDate || !precision) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = precision === 'YEAR' ? 6 : Number(match[2]);
  const day = precision === 'DAY' ? Number(match[3]) : 15;

  let months = (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month);
  if (precision === 'DAY' && now.getDate() < day) months -= 1;
  if (months < 0) return null;
  if (months >= 12) return { unit: 'years', count: Math.floor(months / 12) };
  return { unit: 'months', count: Math.max(1, months) };
}
