import { z } from 'zod';
import { MAP_ITEM_TYPES, ORGANIZATION_KINDS, SPECIES } from '../enums.js';
import { photoVariantSchema } from './media.js';

export const MAP_MAX_ITEMS = 500;
/** Own cap of the ORG layer, so organizations never take room from alerts. */
export const MAP_MAX_ORGS = 100;

export const mapQuerySchema = z.object({
  /** "minLng,minLat,maxLng,maxLat" */
  bbox: z.string().regex(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/),
  /** Filters alerts, found reports and sightings; ORG items ignore it. */
  species: z.enum(SPECIES).optional(),
  /** CSV of MAP_ITEM_TYPES; default all. */
  types: z.string().optional(),
  /** Found reports and sightings at or after it; ACTIVE alerts and ORG items always show. */
  since: z.iso.datetime().optional(),
});
export type MapQuery = z.input<typeof mapQuerySchema>;

export const mapItemSchema = z.object({
  type: z.enum(MAP_ITEM_TYPES),
  id: z.uuid(),
  lat: z.number(),
  lng: z.number(),
  /** Null only on ORG items. */
  species: z.enum(SPECIES).nullable(),
  /** ORG: the organization name. */
  title: z.string(),
  thumb: photoVariantSchema.nullable(),
  at: z.iso.datetime(),
  /** The alert a sighting belongs to (ALERT and SIGHTING items). */
  alertId: z.uuid().nullable(),
  /** ORG items only (else null). */
  orgKind: z.enum(ORGANIZATION_KINDS).nullable(),
  /** ORG items only: the organization's public slug (else null). */
  slug: z.string().nullable(),
});
export type MapItem = z.infer<typeof mapItemSchema>;
export const mapResponseSchema = z.object({
  items: z.array(mapItemSchema),
  truncated: z.boolean(),
});
