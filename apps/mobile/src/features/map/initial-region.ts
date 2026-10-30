import { type AlertZone } from '@patudos/shared';
import { MAP_MAX_SPAN_DEG, type MapRegion } from './bbox';

/** ~111 km per degree of latitude. */
const KM_PER_DEG = 111;
/** Never closer than ~city level. */
const MIN_DELTA = 0.1;

/** The alert zone with a margin around its circle (2.5 × radius across), at most the API's 2°. */
export function zoneRegion(zone: Pick<AlertZone, 'location' | 'radiusM'>): MapRegion {
  const delta = Math.min(
    MAP_MAX_SPAN_DEG,
    Math.max(MIN_DELTA, (zone.radiusM / 1000 / KM_PER_DEG) * 2.5),
  );
  return {
    latitude: zone.location.lat,
    longitude: zone.location.lng,
    latitudeDelta: Math.round(delta * 1000) / 1000,
    longitudeDelta: Math.round(delta * 1000) / 1000,
  };
}

/**
 * Where the map opens (DES-11): the user's alert zone, else the last region viewed on this
 * phone, else null (the caller shows the whole country and asks to zoom in).
 */
export function initialMapRegion(input: {
  zone: Pick<AlertZone, 'location' | 'radiusM'> | null;
  lastRegion: MapRegion | null;
}): MapRegion | null {
  if (input.zone) return zoneRegion(input.zone);
  return input.lastRegion;
}
