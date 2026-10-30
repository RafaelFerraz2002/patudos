import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type MapRegion } from './bbox';

interface MapPrefsState {
  /** The last region the map settled on (only regions the API can load, ≤ 2°). */
  lastRegion: MapRegion | null;
  /** Set once AsyncStorage has been read: the map waits for it before choosing where to open. */
  hydrated: boolean;
  setLastRegion: (region: MapRegion) => void;
}

/** Map preferences of this phone (DES-11): where to reopen the map when there is no alert zone. */
export const useMapPrefs = create<MapPrefsState>()(
  persist(
    (set) => ({
      lastRegion: null,
      hydrated: false,
      setLastRegion: (lastRegion) => set({ lastRegion }),
    }),
    {
      name: 'patudos.map-prefs',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ lastRegion: s.lastRegion }),
      onRehydrateStorage: () => () => useMapPrefs.setState({ hydrated: true }),
    },
  ),
);
