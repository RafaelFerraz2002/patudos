const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

/**
 * A calendar date `YYYY-MM-DD` (the legal version) in pt-PT words: "30 de outubro de 2026".
 * Parsed by hand, never through `Date` with a time zone, so the day cannot move. Throws on
 * anything that is not a real date (a typo in `LEGAL_VERSION` must break the build).
 */
export function formatLegalDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error(`Not a YYYY-MM-DD date: ${iso}`);
  const [year, month, day] = match.slice(1).map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth)
    throw new Error(`Not a real date: ${iso}`);
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}
