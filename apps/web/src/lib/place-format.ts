import type { NearbyPlace } from '@patudos/shared';
import { t } from './i18n';

/**
 * Pure formatting for places and organizations, safe in client components (unlike
 * `organizations.ts` and `places.ts`, which read request headers or talk to the API).
 */

/**
 * Three decimals (~110 m): what the visitor's position is cut to before it leaves this server
 * (R11). Enough to rank vets a few km away; not a doorstep.
 */
export function roundCoord(n: number): number {
  return Math.round(n * 1000) / 1000;
}

const km = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

/** "1,2 km" (the API already rounds to one decimal). */
export function formatDistanceKm(distanceKm: number): string {
  return t('places.guidance.distance', { km: km.format(distanceKm) });
}

/** OpenStreetMap directions to an exact, public point (a business, never a person). */
export function directionsHref(location: { lat: number; lng: number }): string {
  return `https://www.openstreetmap.org/directions?to=${location.lat},${location.lng}`;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/\s+/g, '')}`;
}

/** "+351 200 000 001" for Portuguese numbers; anything else as stored. */
export function formatPhone(phone: string): string {
  const pt = /^\+351(\d{3})(\d{3})(\d{3})$/.exec(phone.replace(/\s+/g, ''));
  return pt ? `+351 ${pt[1]} ${pt[2]} ${pt[3]}` : phone;
}

/**
 * Opening hours on one line: an organization types them over several lines, OSM tags them as
 * one value (`Mo-Fr 09:00-19:00`), shown as tagged. Null when there is nothing to show.
 */
export function oneLineHours(hours: string | null | undefined): string | null {
  const lines = (hours ?? '')
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines.join(' · ') : null;
}

/** An organization shows its own kind ("Associação"); an OSM place its place kind (R3). */
export function placeKindLabel(place: Pick<NearbyPlace, 'kind' | 'org'>): string {
  return place.org ? t(`org.kind.${place.org.kind}`) : t(`places.kind.${place.kind}`);
}

/** ODbL: the attribution shows under any list with at least one OpenStreetMap item (R13). */
export function hasOsmPlaces(places: readonly Pick<NearbyPlace, 'source'>[]): boolean {
  return places.some((p) => p.source === 'OSM');
}
