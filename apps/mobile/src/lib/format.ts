/** "1,2" (locale decimal separator, at most one decimal, never negative). */
export function formatKm(km: number, locale: string): string {
  const value = Math.max(0, Math.round(km * 10) / 10);
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  } catch {
    return String(value);
  }
}
