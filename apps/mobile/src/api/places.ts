import {
  type LatLng,
  nearbyPlacePageSchema,
  PLACES_GUIDANCE_RADIUS_KM,
  PLACES_LIMIT,
} from '@patudos/shared';
import { fetchMaybeAuthed, withQuery } from './posts';

/**
 * Vets, shelters and municipal kennels near a point (OpenStreetMap places merged with verified
 * organizations). With a session the API hides organizations blocked either way, so the token
 * goes along whenever there is one.
 */
export const placesApi = {
  /** The guidance asks for the widest radius and the first page (nearest first, R6). */
  guidance: ({ lat, lng }: LatLng) =>
    fetchMaybeAuthed(
      withQuery('/v1/places/nearby', {
        lat,
        lng,
        radiusKm: PLACES_GUIDANCE_RADIUS_KM,
        limit: PLACES_LIMIT.default,
      }),
      { schema: nearbyPlacePageSchema },
    ),
};
