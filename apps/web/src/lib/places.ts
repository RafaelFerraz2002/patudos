import {
  nearbyPlacePageSchema,
  PLACES_GUIDANCE_RADIUS_KM,
  PLACES_LIMIT,
  type NearbyPlacePage,
  roundPlaceCoord,
} from '@patudos/shared';
import { apiGet, ApiRequestError } from './api';

/**
 * Server side of the found-animal guidance ("Leva-o a um veterinário"): the nearest vets,
 * shelters and verified organizations around a point. The browser never calls the API — the
 * alert page asks here while rendering, the collar page through `POST /api/places/nearby`.
 */

/**
 * `/v1/places/nearby` for a point cut to 3 decimals (R11): the widest radius, because the list
 * is nearest-first and cut at 5 (R6).
 */
export function nearbyPlacesPath(point: { lat: number; lng: number }): string {
  const query = new URLSearchParams({
    lat: String(roundPlaceCoord(point.lat)),
    lng: String(roundPlaceCoord(point.lng)),
    radiusKm: String(PLACES_GUIDANCE_RADIUS_KM),
    limit: String(PLACES_LIMIT.default),
  });
  return `/v1/places/nearby?${query.toString()}`;
}

/**
 * How long the alert page waits for the list while rendering: the guidance is secondary to the
 * forms above it, so a slow lookup gives the "Tentar outra vez" state instead of a slow page.
 */
export const PLACES_SSR_TIMEOUT_MS = 2_000;

/** Throws `ApiRequestError` (or a zod error) like `apiGet`: the route handler passes them on. */
export function fetchNearbyPlaces(
  point: { lat: number; lng: number },
  ip: string | undefined,
  timeoutMs?: number,
): Promise<NearbyPlacePage> {
  return apiGet(nearbyPlacesPath(point), nearbyPlacePageSchema, { ip, timeoutMs });
}

/**
 * For server rendering: null on any failure (also after PLACES_SSR_TIMEOUT_MS), so the
 * guidance never breaks or holds up the page it sits on.
 * The log carries the error only, never the point.
 */
export async function getNearbyPlaces(
  point: { lat: number; lng: number },
  ip: string | undefined,
): Promise<NearbyPlacePage | null> {
  try {
    return await fetchNearbyPlaces(point, ip, PLACES_SSR_TIMEOUT_MS);
  } catch (err) {
    // Status and code only: a message (zod's, say) could echo what was sent.
    const reason =
      err instanceof ApiRequestError
        ? `${err.statusCode} ${err.code}`
        : err instanceof Error
          ? err.name
          : 'unknown';
    console.warn(`[places] nearby lookup failed (${reason})`);
    return null;
  }
}
