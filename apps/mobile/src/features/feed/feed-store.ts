import { type LatLng, NEARBY_RADIUS_KM } from '@patudos/shared';
import { create } from 'zustand';

export type FeedTab = 'following' | 'nearby';

/** Radius choices offered on the "Perto de ti" feed (all within NEARBY_RADIUS_KM). */
export const RADIUS_OPTIONS_KM = [5, 10, 25] as const;
export type RadiusKm = (typeof RADIUS_OPTIONS_KM)[number];

interface FeedState {
  tab: FeedTab;
  radiusKm: RadiusKm;
  /** Last position used for the nearby feed; kept for the session so tab switches don't re-locate. */
  coords: LatLng | null;
  setTab: (tab: FeedTab) => void;
  setRadiusKm: (radiusKm: RadiusKm) => void;
  setCoords: (coords: LatLng | null) => void;
}

const DEFAULT_RADIUS: RadiusKm = RADIUS_OPTIONS_KM.includes(NEARBY_RADIUS_KM.default as RadiusKm)
  ? (NEARBY_RADIUS_KM.default as RadiusKm)
  : 10;

/** UI-only preferences of the feed tab (server data stays in TanStack Query). */
export const useFeedStore = create<FeedState>((set) => ({
  tab: 'following',
  radiusKm: DEFAULT_RADIUS,
  coords: null,
  setTab: (tab) => set({ tab }),
  setRadiusKm: (radiusKm) => set({ radiusKm }),
  setCoords: (coords) => set({ coords }),
}));

/** Coordinates rounded to ~10 m so tiny GPS jitter doesn't create new query keys. */
export function roundCoords(coords: LatLng): LatLng {
  return { lat: Math.round(coords.lat * 1e4) / 1e4, lng: Math.round(coords.lng * 1e4) / 1e4 };
}
