import { type LatLng } from '@patudos/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApproxLocation } from '@/features/feed/use-location';

/**
 * State of a LocationPicker: the pin starts at the device position when permission was already
 * granted (located silently, never prompting). "Usar a minha localização" moves the pin to the
 * device position, showing the explanation card (`askLocation`) before any system prompt.
 * With `initial` (editing a saved place) the pin starts there and GPS never moves it on its own.
 */
export function usePinLocation(initial: LatLng | null = null) {
  const location = useApproxLocation();
  const { request, coords } = location;
  const [pin, setPin] = useState<LatLng | null>(initial);
  const [askLocation, setAskLocation] = useState(false);
  // The GPS fix only moves the pin until the user places it by hand.
  const followGps = useRef(initial === null);

  useEffect(() => {
    if (followGps.current) void request({ silent: true });
  }, [request]);

  useEffect(() => {
    if (coords && followGps.current) setPin(coords);
  }, [coords]);

  const onChange = useCallback((value: LatLng) => {
    followGps.current = false;
    setPin(value);
  }, []);

  const locateMe = useCallback(() => {
    followGps.current = true;
    if (coords) setPin({ ...coords });
    else setAskLocation(true);
  }, [coords]);

  const dismissAsk = useCallback(() => setAskLocation(false), []);

  return {
    pin,
    onChange,
    locateMe,
    location,
    /** Show the LocationCard (explanation → prompt, denied, blocked, unavailable…). */
    showLocationCard: askLocation && location.status !== 'granted',
    dismissAsk,
    locating: location.status === 'locating',
  };
}
