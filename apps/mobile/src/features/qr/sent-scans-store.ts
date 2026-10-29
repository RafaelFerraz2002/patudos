import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** How many collars a phone remembers (oldest dropped first). */
export const SENT_SCANS_MAX = 20;

export interface SentScan {
  token: string;
  /** Who sent it: another account on the same phone never sees it. */
  userId: string;
  scanId: string;
}

interface SentScansState {
  items: SentScan[];
  remember: (scan: SentScan) => void;
  clear: () => void;
}

/**
 * The last signed-in "Encontrei este animal" sent per collar token, so reopening `/q/<token>`
 * shows "Falar com o dono" on that find instead of an empty form (a second send would create
 * another QrScan). A preference, not server state: persisted in AsyncStorage.
 */
export const useSentScans = create<SentScansState>()(
  persist(
    (set) => ({
      items: [],
      remember: (scan) =>
        set((s) => ({
          items: [
            ...s.items.filter((i) => !(i.token === scan.token && i.userId === scan.userId)),
            scan,
          ].slice(-SENT_SCANS_MAX),
        })),
      clear: () => set({ items: [] }),
    }),
    {
      name: 'patudos.sent-scans',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ items: s.items }),
    },
  ),
);

/** The scan id `userId` last sent for `token`, if any. */
export function useSentScanId(token: string, userId: string | null | undefined): string | null {
  return useSentScans(
    (s) =>
      (userId && s.items.find((i) => i.token === token && i.userId === userId)?.scanId) || null,
  );
}
