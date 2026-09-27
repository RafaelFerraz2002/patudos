'use client';

import { useEffect } from 'react';

/**
 * Sets `<html data-hydrated="1">` once React has hydrated the page. The Playwright suite waits
 * for it before interacting (apps/web/e2e); it changes nothing for visitors.
 */
export function HydrationMarker() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = '1';
  }, []);
  return null;
}
