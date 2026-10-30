import { type NearbyPlace } from '@patudos/shared';

/** "1,2" for `places.guidance.distance` ("{{km}} km"); the API already rounds to one decimal. */
export function formatKm(km: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(km);
}

/** An organization's multi-line hours joined with " · "; OSM `opening_hours` as tagged. */
export function oneLineHours(hours: string | null | undefined): string | null {
  const lines = (hours ?? '')
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines.join(' · ') : null;
}

/** The ODbL attribution goes under any list with at least one OpenStreetMap place (R13). */
export function hasOsmPlaces(places: readonly Pick<NearbyPlace, 'source'>[]): boolean {
  return places.some((place) => place.source === 'OSM');
}
