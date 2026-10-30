import { type Breadcrumb } from '@sentry/react-native';

/**
 * Sentry `beforeBreadcrumb` (decision 200). By default the SDK records every fetch/XHR with its full
 * URL (`/v1/feed/nearby?lat=…&lng=…`, `/v1/map?bbox=…`: the user's position), console output and
 * touches (accessible labels carry names of people and animals). The privacy policy says Sentry
 * gets no location, so only navigation and HTTP breadcrumbs are kept, with whitelisted fields and
 * without query strings or fragments; everything else is dropped. Pure, so it is unit-tested.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const { category, type } = breadcrumb;
  if (category === 'navigation') {
    return keep(breadcrumb, pick(breadcrumb.data, ['from', 'to']), true);
  }
  if (type === 'http' || category === 'fetch' || category === 'xhr') {
    return keep(breadcrumb, pick(breadcrumb.data, ['method', 'url', 'status_code']), false);
  }
  return null;
}

/** `https://h/p?q#f` → `https://h/p` (also for relative paths). */
export const stripQuery = (url: string): string => url.replace(/[?#].*$/s, '');

const STRIPPED = new Set(['url', 'from', 'to']);

function pick(data: Breadcrumb['data'], keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const value: unknown = data?.[key];
    if (STRIPPED.has(key)) {
      if (typeof value === 'string') out[key] = stripQuery(value);
    } else if (typeof value === 'string' || typeof value === 'number') {
      out[key] = value;
    }
  }
  return out;
}

function keep(source: Breadcrumb, data: Record<string, unknown>, withMessage: boolean): Breadcrumb {
  const out: Breadcrumb = { data };
  if (source.type !== undefined) out.type = source.type;
  if (source.category !== undefined) out.category = source.category;
  if (source.level !== undefined) out.level = source.level;
  if (source.timestamp !== undefined) out.timestamp = source.timestamp;
  if (withMessage && source.message !== undefined) out.message = stripQuery(source.message);
  return out;
}
