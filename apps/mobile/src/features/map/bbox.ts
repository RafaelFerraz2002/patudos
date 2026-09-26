/** Same shape as react-native-maps' `Region`. */
export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

/** `[minLng, minLat, maxLng, maxLat]` */
export type Bounds = [number, number, number, number];

/** Widest bbox the API accepts on either axis (GET /map → 422 `bbox` beyond it). */
export const MAP_MAX_SPAN_DEG = 2;
/** Google/Apple tiles are 256 pt wide at zoom 0. */
const TILE_SIZE = 256;
const MAX_ZOOM = 20;
const PRECISION = 1000;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const floor3 = (value: number) => Math.floor(value * PRECISION) / PRECISION;
const ceil3 = (value: number) => Math.ceil(value * PRECISION) / PRECISION;

/**
 * Visible bounds rounded outwards to 3 decimals (~100 m), so tiny pans reuse the same query
 * key and the rounded box still covers the whole screen.
 */
export function regionToBounds(region: MapRegion): Bounds {
  const halfLat = region.latitudeDelta / 2;
  const halfLng = region.longitudeDelta / 2;
  return [
    clamp(floor3(region.longitude - halfLng), -180, 180),
    clamp(floor3(region.latitude - halfLat), -90, 90),
    clamp(ceil3(region.longitude + halfLng), -180, 180),
    clamp(ceil3(region.latitude + halfLat), -90, 90),
  ];
}

/** "minLng,minLat,maxLng,maxLat" for GET /map. */
export function regionToBbox(region: MapRegion): string {
  return regionToBounds(region)
    .map((value) => value.toFixed(3))
    .join(',');
}

/**
 * True when the rounded bbox would span more than MAP_MAX_SPAN_DEG on either axis: the map
 * then asks the user to zoom in instead of fetching. Exactly 2° counts as too large, because
 * the outward rounding and float subtraction can tip it over the API limit.
 */
export function regionSpanTooLarge(region: MapRegion): boolean {
  const [minLng, minLat, maxLng, maxLat] = regionToBounds(region);
  const limit = MAP_MAX_SPAN_DEG - 0.5 / PRECISION;
  return maxLng - minLng > limit || maxLat - minLat > limit;
}

/** Web-mercator zoom level (what supercluster expects) for a region shown `width` pt wide. */
export function regionToZoom(region: MapRegion, width: number): number {
  const zoom = Math.log2((360 * (width / TILE_SIZE)) / region.longitudeDelta);
  if (!Number.isFinite(zoom)) return zoom > 0 ? MAX_ZOOM : 0;
  return clamp(Math.round(zoom), 0, MAX_ZOOM);
}

/** Longitude span that shows `zoom` on a map `width` pt wide (inverse of regionToZoom). */
export function zoomToDelta(zoom: number, width: number): number {
  return (360 * (width / TILE_SIZE)) / 2 ** zoom;
}
