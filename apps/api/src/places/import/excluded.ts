import { type OsmPlaceRow } from '../place-writes.js';

export interface ExcludedOsmElement {
  osmType: OsmPlaceRow['osmType'];
  osmId: bigint;
}

/**
 * OpenStreetMap elements never imported, on request (e.g. a vet who works from home and asked
 * to be left out). Adding one here and re-running the import deletes the row, and it never
 * comes back (docs/operacoes.md §10). Keep a comment with the date and the reason.
 */
export const EXCLUDED_OSM_ELEMENTS: readonly ExcludedOsmElement[] = [];
