import { nearbyPlacePageSchema, type NearbyPlacePage } from '@patudos/shared';
import { roundCoord } from './place-format';

/** This site's route handler for the guidance list (the browser never calls the API). */
export const NEARBY_PLACES_ROUTE = '/api/places/nearby';

/**
 * Browser side of the guidance list: POSTs the point (never in a URL, R11), already cut to 3
 * decimals, and answers the validated page — or null on any failure (network, 429, 5xx,
 * unexpected body): the card then offers "Tentar outra vez".
 */
export async function requestNearbyPlaces(point: {
  lat: number;
  lng: number;
}): Promise<NearbyPlacePage | null> {
  try {
    const res = await fetch(NEARBY_PLACES_ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lat: roundCoord(point.lat), lng: roundCoord(point.lng) }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const parsed = nearbyPlacePageSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
