import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { pushSupported } from './push';
import { type PushState, readPushState } from './push-state';

/**
 * The moments an owner (or a finder) certainly wants push, where the app explains and asks
 * (PROD-01): after publishing a lost alert, after sharing/printing the collar QR tag, after
 * sending a chat message, after registering a found animal, after a signed-in finder says
 * "Está comigo" (app sighting or collar find: the owner may answer them in the app) and after
 * saving a health booklet entry with a next date (its reminder is a push).
 */
export const PUSH_PROMPT_MOMENTS = [
  'alertCreated',
  'qrTag',
  'chatMessage',
  'foundReport',
  'haveIt',
  'healthReminder',
] as const;
export type PushPromptMoment = (typeof PUSH_PROMPT_MOMENTS)[number];

/** How many dismissed alert banners a phone remembers (oldest dropped first). */
export const DISMISSED_BANNERS_MAX = 50;

/**
 * Ask at `moment`? Only when the system can still show its prompt (never asked, or refused
 * once on Android) and the user has not said "Agora não" / refused at this kind of moment.
 */
export function shouldPromptForPush(
  state: PushState,
  moment: PushPromptMoment,
  declined: readonly PushPromptMoment[],
): boolean {
  return (state === 'undetermined' || state === 'denied') && !declined.includes(moment);
}

/** The owner's ACTIVE alert banner: whenever push is off and it was not dismissed there. */
export function shouldShowPushBanner(state: PushState, dismissed: boolean): boolean {
  return state !== 'loading' && state !== 'granted' && !dismissed;
}

interface PushPromptState {
  /** Moments where the user said no (sheet or system prompt): never asked there again. */
  declined: PushPromptMoment[];
  /** Alerts whose "Ativa as notificações" banner was closed. */
  dismissedBanners: string[];
  /** The explanation sheet to show now (PushPromptHost); not persisted. */
  pending: PushPromptMoment | null;
  /** The alert the sheet was asked for (right after publishing it). */
  pendingAlertId: string | null;
  /**
   * That alert's banner waits while the system prompt is open and, after a "no", for the rest of
   * this visit to the alert (one ask per moment, never sheet then banner); not persisted, so the
   * warning is back on the next visit while push is off (PROD-01). Cleared when the banner unmounts.
   */
  bannerHeldFor: string | null;
  decline: (moment: PushPromptMoment) => void;
  dismissBanner: (alertId: string) => void;
  holdBanner: (alertId: string | null) => void;
  setPending: (moment: PushPromptMoment | null, context?: PushPromptContext) => void;
}

export interface PushPromptContext {
  alertId?: string;
}

/** Push-prompt preferences of this phone (persisted in AsyncStorage; kept across sign-outs). */
export const usePushPromptStore = create<PushPromptState>()(
  persist(
    (set) => ({
      declined: [],
      dismissedBanners: [],
      pending: null,
      pendingAlertId: null,
      bannerHeldFor: null,
      decline: (moment) =>
        set((s) => (s.declined.includes(moment) ? s : { declined: [...s.declined, moment] })),
      dismissBanner: (alertId) =>
        set((s) => ({
          dismissedBanners: [...s.dismissedBanners.filter((id) => id !== alertId), alertId].slice(
            -DISMISSED_BANNERS_MAX,
          ),
        })),
      holdBanner: (bannerHeldFor) => set({ bannerHeldFor }),
      setPending: (pending, context) =>
        set({ pending, pendingAlertId: pending ? (context?.alertId ?? null) : null }),
    }),
    {
      name: 'patudos.push-prompt',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ declined: s.declined, dismissedBanners: s.dismissedBanners }),
    },
  ),
);

/**
 * Call right after one of the moments: shows the explanation sheet (PushPromptHost) when the
 * permission can still be asked for and the user did not refuse at this moment before. Never
 * shows the system prompt by itself and never throws.
 */
export async function askForPushAt(
  moment: PushPromptMoment,
  context?: PushPromptContext,
): Promise<void> {
  if (!pushSupported()) return;
  const state = await readPushState();
  const store = usePushPromptStore.getState();
  if (store.pending || !shouldPromptForPush(state, moment, store.declined)) return;
  store.setPending(moment, context);
}
