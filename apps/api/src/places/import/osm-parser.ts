import { isHttpUrl, type PlaceKind } from '@patudos/shared';
import { type OsmPlaceRow } from '../place-writes.js';
import { EXCLUDED_OSM_ELEMENTS, type ExcludedOsmElement } from './excluded.js';

/**
 * Pure parser of the Overpass response (no I/O): OpenStreetMap vets and animal shelters in
 * Portugal → rows for `Place`. Tested on a hand-written fixture (osm-parser.spec.ts).
 */
export type ParsedPlace = OsmPlaceRow;

export type SkipReason =
  'unnamed' | 'noPoint' | 'duplicate' | 'excluded' | 'unknownKind';

export interface ParseResult {
  rows: ParsedPlace[];
  skipped: Record<SkipReason, number>;
}

type Tags = Record<string, string | undefined>;

export const NAME_MAX = 120;
export const ADDRESS_MAX = 200;
export const WEBSITE_MAX = 200;
export const OPENING_HOURS_MAX = 500;

const ELEMENT_TYPES = {
  node: 'NODE',
  way: 'WAY',
  relation: 'RELATION',
} as const satisfies Record<string, OsmPlaceRow['osmType']>;

/** R9: an official (municipal) collection centre, by name or operator. */
const OFFICIAL_KENNEL =
  /\b(canil|gatil)\b.*\b(municipal|intermunicipal)\b|centro de recolha oficial|\bCRO\b/i;
const PUBLIC_OPERATOR_TYPES = new Set(['government', 'public']);

/** `amenity=veterinary` → VET; `amenity=animal_shelter` → KENNEL (R9) or SHELTER. */
export function placeKindOf(tags: Tags): PlaceKind | null {
  if (tags.amenity === 'veterinary') return 'VET';
  if (tags.amenity !== 'animal_shelter') return null;
  const official =
    PUBLIC_OPERATOR_TYPES.has(tags['operator:type']?.trim() ?? '') ||
    OFFICIAL_KENNEL.test(tags.name ?? '') ||
    OFFICIAL_KENNEL.test(tags.operator ?? '');
  return official ? 'KENNEL' : 'SHELTER';
}

/** Trimmed, cut to `max` characters (whole code points); null when empty. */
function text(value: string | undefined, max: number): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const chars = Array.from(trimmed);
  return chars.length > max ? chars.slice(0, max).join('').trimEnd() : trimmed;
}

/**
 * `addr:full`, or "<street>, <number>, <postcode> <locality>" without empty parts; null when
 * there is neither a street nor a locality (a postcode or a number alone is not an address).
 */
export function formatAddress(tags: Tags): string | null {
  const full = text(tags['addr:full'], ADDRESS_MAX);
  if (full) return full;
  const street = text(tags['addr:street'], ADDRESS_MAX);
  const locality =
    text(tags['addr:city'], ADDRESS_MAX) ??
    text(tags['addr:place'], ADDRESS_MAX) ??
    text(tags['addr:suburb'], ADDRESS_MAX);
  if (!street && !locality) return null;
  const postcodeLocality = [text(tags['addr:postcode'], 20), locality]
    .filter(Boolean)
    .join(' ');
  const parts = [
    street,
    street ? text(tags['addr:housenumber'], 20) : null,
    postcodeLocality || null,
  ].filter((p): p is string => Boolean(p));
  return text(parts.join(', '), ADDRESS_MAX);
}

const PHONE = /^\+?[0-9]{9,15}$/;

/**
 * The first valid number of a `;`-separated OSM phone value: separators removed, `00` → `+`,
 * 9-digit Portuguese numbers (starting with 2 or 9) get +351. Null when none is valid.
 */
export function parsePhone(...values: (string | undefined)[]): string | null {
  for (const value of values) {
    for (const raw of value?.split(';') ?? []) {
      let phone = raw.replace(/[\s\-.()/]/g, '');
      if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
      if (/^[29][0-9]{8}$/.test(phone)) phone = `+351${phone}`;
      if (PHONE.test(phone)) return phone;
    }
  }
  return null;
}

function parseWebsite(...values: (string | undefined)[]): string | null {
  for (const value of values) {
    const url = value?.split(';')[0]?.trim();
    if (url && url.length <= WEBSITE_MAX && isHttpUrl(url)) return url;
  }
  return null;
}

function parseOpeningHours(value: string | undefined): string | null {
  const hours = value?.trim();
  // Cutting an opening_hours expression would change its meaning: too long → none.
  return hours && hours.length <= OPENING_HOURS_MAX ? hours : null;
}

interface OverpassElement {
  type?: unknown;
  id?: unknown;
  lat?: unknown;
  lon?: unknown;
  center?: { lat?: unknown; lon?: unknown };
  tags?: Tags;
}

function pointOf(el: OverpassElement): { lat: number; lng: number } | null {
  const source = el.type === 'node' ? el : el.center;
  const lat = source?.lat;
  const lng = source?.lon;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export function parseOverpass(
  json: unknown,
  options: { excluded?: readonly ExcludedOsmElement[] } = {},
): ParseResult {
  const elements = (json as { elements?: unknown } | null)?.elements;
  if (!Array.isArray(elements)) {
    throw new Error('Unexpected Overpass response: no "elements" array');
  }
  const excluded = new Set(
    (options.excluded ?? EXCLUDED_OSM_ELEMENTS).map(
      (e) => `${e.osmType}/${e.osmId}`,
    ),
  );
  const skipped: Record<SkipReason, number> = {
    unnamed: 0,
    noPoint: 0,
    duplicate: 0,
    excluded: 0,
    unknownKind: 0,
  };
  const seen = new Set<string>();
  const rows: ParsedPlace[] = [];

  for (const el of elements as OverpassElement[]) {
    const osmType =
      typeof el.type === 'string'
        ? ELEMENT_TYPES[el.type as keyof typeof ELEMENT_TYPES]
        : undefined;
    const id = el.id;
    const tags = el.tags ?? {};
    const kind = placeKindOf(tags);
    if (
      !osmType ||
      typeof id !== 'number' ||
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      !kind
    ) {
      skipped.unknownKind += 1;
      continue;
    }
    const key = `${osmType}/${id}`;
    if (seen.has(key)) {
      skipped.duplicate += 1;
      continue;
    }
    seen.add(key);
    if (excluded.has(key)) {
      skipped.excluded += 1;
      continue;
    }
    const location = pointOf(el);
    if (!location) {
      skipped.noPoint += 1;
      continue;
    }
    const name = text(tags.name, NAME_MAX);
    if (!name) {
      skipped.unnamed += 1;
      continue;
    }
    rows.push({
      osmType,
      osmId: BigInt(id),
      kind,
      name,
      addressText: formatAddress(tags),
      location,
      phone: parsePhone(tags.phone, tags['contact:phone']),
      website: parseWebsite(tags.website, tags['contact:website']),
      openingHours: parseOpeningHours(tags.opening_hours),
    });
  }
  return { rows, skipped };
}
