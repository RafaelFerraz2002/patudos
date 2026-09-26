'use client';

import dynamic from 'next/dynamic';
import { copy } from '@/lib/copy';
import type { AlertMapProps } from './AlertMapClient';

// Leaflet touches `window` on import, so the map only ever renders in the browser.
// (`ssr: false` is only allowed inside a client component in the App Router.)
const AlertMapClient = dynamic(() => import('./AlertMapClient'), {
  ssr: false,
  loading: () => (
    <div className="map map--loading" aria-busy="true">
      {copy.alert.mapLoading}
    </div>
  ),
});

export function AlertMap(props: AlertMapProps) {
  return <AlertMapClient {...props} />;
}
