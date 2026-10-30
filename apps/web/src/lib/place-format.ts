import {
  type NearbyPlace,
  OSM_DAYS,
  type OpeningHoursLabels,
  placeHours as sharedPlaceHours,
} from '@patudos/shared';
import { t } from './i18n';

/**
 * Pure formatting for places and organizations, safe in client components (unlike
 * `organizations.ts` and `places.ts`, which read request headers or talk to the API). The
 * point rounding, hours and attribution rule live in `@patudos/shared` (place-format.ts), the
 * same code the app runs.
 */

const km = new Intl.NumberFormat('pt-PT', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

/** "1,2 km" (the API already rounds to one decimal). */
export function formatDistanceKm(distanceKm: number): string {
  return t('places.guidance.distance', { km: km.format(distanceKm) });
}

/**
 * Directions to an exact, public point (a business, never a person). A Google Maps universal
 * link: on a phone it opens the maps app with the route from where the visitor is; the
 * OpenStreetMap site asked a finder to type their own starting address (PLAN §8, 136).
 */
export function directionsHref(location: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/\s+/g, '')}`;
}

/** "+351 200 000 001" for Portuguese numbers; anything else as stored. */
export function formatPhone(phone: string): string {
  const pt = /^\+351(\d{3})(\d{3})(\d{3})$/.exec(phone.replace(/\s+/g, ''));
  return pt ? `+351 ${pt[1]} ${pt[2]} ${pt[3]}` : phone;
}

/** `places.hours.*` for the shared hours formatter. */
export function hoursLabels(): OpeningHoursLabels {
  const days = Object.fromEntries(
    OSM_DAYS.map((day) => [day, t(`places.hours.days.${day}`)]),
  ) as OpeningHoursLabels['days'];
  return {
    days,
    open24h: t('places.hours.open24h'),
    allDay: t('places.hours.allDay'),
    closed: t('places.hours.closed'),
  };
}

/**
 * The hours line of a place: an organization's own lines joined with " · ", an OSM value in
 * pt-PT words ("Seg–Sex 09:00–19:00"), or null (nothing, or an OSM value we cannot translate).
 */
export function placeHours(place: Pick<NearbyPlace, 'source' | 'openingHours'>): string | null {
  return sharedPlaceHours(place, hoursLabels());
}

/** An organization shows its own kind ("Associação"); an OSM place its place kind (R3). */
export function placeKindLabel(place: Pick<NearbyPlace, 'kind' | 'org'>): string {
  return place.org ? t(`org.kind.${place.org.kind}`) : t(`places.kind.${place.kind}`);
}
