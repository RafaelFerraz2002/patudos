import { MAP_ITEM_TYPES, type MapItemType, type Species } from '@patudos/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { mapApi } from '@/api/map';
import { type MapRegion } from './bbox';

interface MapItemsParams {
  /** null while the region is too large to fetch (see regionSpanTooLarge). */
  bbox: string | null;
  species: Species | null;
  types: MapItemType[];
}

/** CSV in the canonical order so toggling back and forth reuses the same key. */
const typesCsv = (types: MapItemType[]) =>
  MAP_ITEM_TYPES.filter((t) => types.includes(t)).join(',');

/** Alerts, found animals and sightings inside `bbox` (public; last 30 days by default). */
export function useMapItems({ bbox, species, types }: MapItemsParams) {
  const csv = typesCsv(types);
  return useQuery({
    queryKey: ['map', bbox, species, csv],
    queryFn: () =>
      mapApi.items({ bbox: bbox as string, species: species ?? undefined, types: csv }),
    enabled: bbox !== null,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

export const REGION_DEBOUNCE_MS = 400;

/** `region`, but only once it has stopped changing for `delay` ms. */
export function useDebouncedRegion(region: MapRegion, delay = REGION_DEBOUNCE_MS): MapRegion {
  const [debounced, setDebounced] = useState(region);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(region), delay);
    return () => clearTimeout(timer);
  }, [region, delay]);
  return debounced;
}
