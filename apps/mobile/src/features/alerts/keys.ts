import { type AlertStatus, type LatLng } from '@patudos/shared';
import { type SightingsOrder } from '@/api/alerts';

export const alertKeys = {
  all: ['alerts'] as const,
  /** Without a status it is the prefix of every "my alerts" list. */
  mine: (status?: AlertStatus) =>
    status ? (['alerts', 'mine', status] as const) : (['alerts', 'mine'] as const),
  nearby: (coords: LatLng, radiusKm: number) =>
    ['alerts', 'nearby', coords.lat, coords.lng, radiusKm] as const,
  detail: (id: string) => ['alerts', 'detail', id] as const,
  /** Without an order it is the prefix of both sightings lists of the alert. */
  sightings: (id: string, order?: SightingsOrder) =>
    order
      ? (['alerts', 'detail', id, 'sightings', order] as const)
      : (['alerts', 'detail', id, 'sightings'] as const),
  matches: (id: string) => ['alerts', 'detail', id, 'matches'] as const,
};
