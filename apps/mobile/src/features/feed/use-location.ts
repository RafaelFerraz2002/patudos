import { type LatLng } from '@patudos/shared';
import * as Location from 'expo-location';
import { useCallback, useRef, useState } from 'react';
import { Linking } from 'react-native';

/**
 * - `idle`: nothing asked yet (the screen shows its own explanation card first).
 * - `explain`: permission was denied before but can be asked again → show the explanation card
 *   and call `confirm()` to open the system prompt.
 * - `locating`: permission granted, fetching a fix.
 * - `granted`: `coords` is set.
 * - `denied`: the user just refused the system prompt (can ask again later).
 * - `blocked`: refused permanently → `openSettings()`.
 * - `unavailable`: permission ok but no fix (services off, timeout…).
 */
export type LocationStatus =
  'idle' | 'explain' | 'locating' | 'granted' | 'denied' | 'blocked' | 'unavailable';

/** Accept a fix from the last few minutes: the feeds only need ~100 m precision. */
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;

/**
 * How long to wait for a fresh fix. Without it `getCurrentPositionAsync` can wait forever (cold
 * GPS indoors, an idle emulator) and "Usar a minha localização" spins with no way out.
 */
export const LOCATION_TIMEOUT_MS = 15_000;

const TIMED_OUT = Symbol('timed-out');

async function currentPositionOrTimeout(): Promise<Location.LocationObject | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), LOCATION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function readPosition(): Promise<LatLng | null> {
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    if (last) return { lat: last.coords.latitude, lng: last.coords.longitude };
    const current = await currentPositionOrTimeout();
    if (current !== TIMED_OUT) {
      return { lat: current.coords.latitude, lng: current.coords.longitude };
    }
    // No fresh fix in time: an older last-known position beats nothing (~100 m precision is enough).
    const stale = await Location.getLastKnownPositionAsync();
    return stale ? { lat: stale.coords.latitude, lng: stale.coords.longitude } : null;
  } catch {
    return null;
  }
}

/**
 * Approximate device position, asked for only when the caller invokes `request()`.
 * The system prompt is never shown cold: the screen explains first (its own card while `idle`,
 * and again via the `explain` status when permission was denied in a previous session).
 */
export function useApproxLocation() {
  const [status, setStatus] = useState<LocationStatus>('idle');
  const [coords, setCoords] = useState<LatLng | null>(null);
  const busy = useRef(false);

  const locate = useCallback(async (): Promise<LatLng | null> => {
    setStatus('locating');
    const position = await readPosition();
    if (position) {
      setCoords(position);
      setStatus('granted');
    } else {
      setStatus('unavailable');
    }
    return position;
  }, []);

  const prompt = useCallback(async (): Promise<LatLng | null> => {
    const asked = await Location.requestForegroundPermissionsAsync();
    if (asked.granted) return locate();
    setStatus(asked.canAskAgain ? 'denied' : 'blocked');
    return null;
  }, [locate]);

  /**
   * Checks the current permission and, when it is undetermined, opens the system prompt.
   * When it was denied before, stops at `explain` so the screen can show why before re-asking.
   * With `{ silent: true }` it only locates if permission is already granted (never prompts).
   */
  const request = useCallback(
    async (options: { silent?: boolean } = {}): Promise<LatLng | null> => {
      if (busy.current) return null;
      busy.current = true;
      try {
        const current = await Location.getForegroundPermissionsAsync();
        if (current.granted) return await locate();
        if (options.silent) return null;
        if (current.status === Location.PermissionStatus.UNDETERMINED) return await prompt();
        setStatus(current.canAskAgain ? 'explain' : 'blocked');
        return null;
      } catch {
        setStatus('unavailable');
        return null;
      } finally {
        busy.current = false;
      }
    },
    [locate, prompt],
  );

  /** "Continuar" on the explanation card → system prompt (or the settings app when blocked). */
  const confirm = useCallback(async (): Promise<LatLng | null> => {
    if (status === 'blocked') {
      await Linking.openSettings();
      return null;
    }
    if (busy.current) return null;
    busy.current = true;
    try {
      return await prompt();
    } catch {
      setStatus('unavailable');
      return null;
    } finally {
      busy.current = false;
    }
  }, [prompt, status]);

  const reset = useCallback(() => {
    setStatus('idle');
    setCoords(null);
  }, []);

  return { status, coords, request, confirm, reset };
}

export type ApproxLocation = ReturnType<typeof useApproxLocation>;
