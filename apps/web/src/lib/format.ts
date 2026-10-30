const LOCALE = 'pt-PT';
const TIME_ZONE = 'Europe/Lisbon';

const dateTime = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: TIME_ZONE,
});

const date = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long', timeZone: TIME_ZONE });

/** "1 de julho de 2026" — the Lisbon calendar day. */
export function formatDate(iso: string): string {
  return date.format(new Date(iso));
}

/** "1 de julho de 2026 às 13:00" — always in Lisbon time, whatever the server's zone. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

/**
 * Amount in euros for copy that already carries the currency (`{{amount}} €`): whole amounts
 * without decimals ("50"), otherwise two decimals with a comma ("50,50").
 */
export function formatEuros(cents: number): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
