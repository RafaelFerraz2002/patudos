import { MAP_ITEM_TYPES, type MapItemType, type Species } from '@patudos/shared';
import { create } from 'zustand';

interface MapState {
  /** Item types shown on the map; never empty. */
  types: MapItemType[];
  /** null = every species. */
  species: Species | null;
  toggleType: (type: MapItemType) => void;
  setSpecies: (species: Species | null) => void;
}

/** Map filters, kept for the session only (UI preferences, not server state). */
export const useMapStore = create<MapState>((set) => ({
  types: [...MAP_ITEM_TYPES],
  species: null,
  toggleType: (type) =>
    set((state) => {
      if (!state.types.includes(type)) {
        return { types: MAP_ITEM_TYPES.filter((t) => t === type || state.types.includes(t)) };
      }
      // At least one type must stay on.
      if (state.types.length === 1) return state;
      return { types: state.types.filter((t) => t !== type) };
    }),
  setSpecies: (species) => set({ species }),
}));
