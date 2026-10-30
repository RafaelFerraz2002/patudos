import { type MapItem } from '@patudos/shared';
import { type Href } from 'expo-router';
import Supercluster from 'supercluster';
import { type Bounds } from './bbox';

export interface ItemProps {
  item: MapItem;
}

export type MapIndex = Supercluster<ItemProps>;

export type MapCluster =
  | { kind: 'cluster'; id: number; lat: number; lng: number; count: number; expansionZoom: number }
  | { kind: 'point'; item: MapItem };

/** Client-side clustering (PLAN §6): the API returns at most MAP_MAX_ITEMS points. */
export function buildIndex(items: MapItem[]): MapIndex {
  const index = new Supercluster<ItemProps>({ radius: 60, maxZoom: 16 });
  index.load(
    items.map((item) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [item.lng, item.lat] },
      properties: { item },
    })),
  );
  return index;
}

/** Clusters and single points inside `bounds` at `zoom`. */
export function clustersFor(index: MapIndex, bounds: Bounds, zoom: number): MapCluster[] {
  return index.getClusters(bounds, Math.round(zoom)).map((feature) => {
    const [lng, lat] = feature.geometry.coordinates as [number, number];
    const props = feature.properties;
    if ('cluster' in props && props.cluster) {
      return {
        kind: 'cluster',
        id: props.cluster_id,
        lat,
        lng,
        count: props.point_count,
        expansionZoom: index.getClusterExpansionZoom(props.cluster_id),
      };
    }
    return { kind: 'point', item: (props as ItemProps).item };
  });
}

/**
 * Alerts and sightings open the alert; found animals open the found report; organizations
 * open their profile.
 */
export function mapItemRoute(item: MapItem): Href | null {
  switch (item.type) {
    case 'ALERT':
      return `/alerts/${encodeURIComponent(item.id)}`;
    case 'SIGHTING':
      return item.alertId ? `/alerts/${encodeURIComponent(item.alertId)}` : null;
    case 'FOUND':
      return `/found/${encodeURIComponent(item.id)}`;
    case 'ORG':
      return item.slug ? `/organizations/${encodeURIComponent(item.slug)}` : null;
  }
}
