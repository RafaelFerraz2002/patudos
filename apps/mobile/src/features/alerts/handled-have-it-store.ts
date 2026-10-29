import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** How many handled "Está comigo" a phone remembers (oldest dropped first). */
export const HANDLED_HAVE_ITS_MAX = 100;

interface HandledHaveItsState {
  /** HAVE_IT sightings the owner marked "Já tratei": no longer pinned on their alert. */
  ids: string[];
  markHandled: (sightingId: string) => void;
}

/**
 * The owner's "Já tratei" on the pinned "Alguém diz ter X" card (a false or scam report
 * otherwise stays above everything). A preference of this phone, like the closed push banners:
 * persisted in AsyncStorage; the sighting itself stays in the list.
 */
export const useHandledHaveIts = create<HandledHaveItsState>()(
  persist(
    (set) => ({
      ids: [],
      markHandled: (sightingId) =>
        set((s) => ({
          ids: [...s.ids.filter((id) => id !== sightingId), sightingId].slice(
            -HANDLED_HAVE_ITS_MAX,
          ),
        })),
    }),
    {
      name: 'patudos.handled-have-its',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ ids: s.ids }),
    },
  ),
);
