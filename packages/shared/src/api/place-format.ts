import { type LatLng } from './social.js';
import { type NearbyPlace } from './places.js';

/**
 * Pure formatting of the found-animal guidance, shared by the web and the app so the privacy
 * cut and what a finder reads are the same on both.
 */

/**
 * Decimals the guidance point is cut to before it leaves the device or the web server (~110 m,
 * R11; decisions 112, 125 and 129). Enough to rank vets a few km away; not a doorstep.
 */
export const PLACES_POINT_DECIMALS = 3;

const FACTOR = 10 ** PLACES_POINT_DECIMALS;

export function roundPlaceCoord(n: number): number {
  return Math.round(n * FACTOR) / FACTOR;
}

export function roundPlacePoint(point: LatLng): LatLng {
  return { lat: roundPlaceCoord(point.lat), lng: roundPlaceCoord(point.lng) };
}

/** An organization's hours, typed over several lines, on one line with " · ". */
export function oneLineHours(hours: string | null | undefined): string | null {
  const lines = (hours ?? '')
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines.join(' · ') : null;
}

/** ODbL: the attribution goes under any list with at least one OpenStreetMap place (R13). */
export function hasOsmPlaces(places: readonly Pick<NearbyPlace, 'source'>[]): boolean {
  return places.some((place) => place.source === 'OSM');
}

export const OSM_DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su', 'PH'] as const;
export type OsmDay = (typeof OSM_DAYS)[number];

/** From the i18n dictionary (`places.hours.*`): each app builds it with its own `t`. */
export interface OpeningHoursLabels {
  days: Record<OsmDay, string>;
  /** The whole value is "every day, all day" (24/7, Mo-Su 00:00-24:00). */
  open24h: string;
  /** All day on some days only ("Seg–Sex 24 horas"). */
  allDay: string;
  closed: string;
}

const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)';
const DAYS = new RegExp(`^(${DAY}(?:\\s*[-,]\\s*${DAY})*)(?:\\s*:)?\\s*(.*)$`);
const TIME_RANGE = /^([01]\d|2[0-4]):([0-5]\d)-([01]\d|2[0-4]):([0-5]\d)$/;
const ALL_DAY = new Set(['00:00-24:00', '24/7']);

function formatDays(raw: string, labels: OpeningHoursLabels): string {
  return raw
    .replace(/\s+/g, '')
    .split(',')
    .map((part) =>
      part
        .split('-')
        .map((day) => labels.days[day as OsmDay])
        .join('–'),
    )
    .join(', ');
}

/** The times of one rule ("09:00-12:30,14:00-19:00", "off"), or null when not understood. */
function formatTimes(raw: string, labels: OpeningHoursLabels): string | null {
  const value = raw.trim();
  if (value === '') return '';
  if (value === 'off' || value === 'closed') return labels.closed;
  if (ALL_DAY.has(value)) return labels.allDay;
  const ranges = value.split(',').map((range) => range.trim());
  if (!ranges.every((range) => TIME_RANGE.test(range))) return null;
  return ranges.map((range) => range.replace('-', '–')).join(', ');
}

/**
 * An OSM `opening_hours` value in the UI's words ("Seg–Sex 09:00–19:00 · Sáb 09:00–13:00",
 * "Aberto 24 horas") for the common forms — weekday ranges and lists, holidays, time ranges,
 * `off`, 24/7. Anything else (months, sunrise, comments, …) gives null: the line is hidden
 * rather than shown in raw OSM syntax. Not a full parser, and no "open now".
 */
export function formatOsmOpeningHours(
  hours: string | null | undefined,
  labels: OpeningHoursLabels,
): string | null {
  const value = hours?.trim();
  if (!value) return null;
  const rules = value
    .split(';')
    .map((rule) => rule.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const rule of rules) {
    const match = DAYS.exec(rule);
    const daysRaw = match?.[1] ?? '';
    const timesRaw = match ? (match[2] ?? '') : rule;
    const times = formatTimes(timesRaw, labels);
    if (times === null || (daysRaw === '' && times === '')) return null;
    const everyDay = daysRaw === '' || daysRaw.replace(/\s+/g, '') === 'Mo-Su';
    if (everyDay && ALL_DAY.has(timesRaw.trim())) {
      out.push(labels.open24h);
      continue;
    }
    out.push([daysRaw ? formatDays(daysRaw, labels) : '', times].filter(Boolean).join(' '));
  }
  return out.length > 0 ? out.join(' · ') : null;
}

/** The hours line of one place: an organization's own text, or the OSM value translated. */
export function placeHours(
  place: Pick<NearbyPlace, 'source' | 'openingHours'>,
  labels: OpeningHoursLabels,
): string | null {
  return place.source === 'ORG'
    ? oneLineHours(place.openingHours)
    : formatOsmOpeningHours(place.openingHours, labels);
}
