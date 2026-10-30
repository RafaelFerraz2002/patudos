import { z } from 'zod';
import { type OrganizationKind, PLACE_KINDS, PLACE_SOURCES, type PlaceKind } from '../enums.js';
import { photoSchema } from './media.js';
import { orgRefSchema } from './org-ref.js';
import { cursorPageSchema } from './pagination.js';
import { latLngSchema } from './social.js';

/**
 * Found-animal guidance ("Leva-o a um veterinário para ler o microchip"): vets, shelters and
 * municipal kennels near a point — OpenStreetMap places merged with verified organizations.
 */
export const PLACES_RADIUS_KM = { min: 1, max: 50, default: 25 } as const;
export const PLACES_LIMIT = { default: 5, max: 20 } as const;
/** The guidance screens ask for the widest radius: the list is nearest-first and cut at 5. */
export const PLACES_GUIDANCE_RADIUS_KM = PLACES_RADIUS_KM.max;
/** ODbL attribution link, shown under any list with OpenStreetMap places. */
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/** The one mapping of an organization's kind to a place kind (associations count as shelters). */
export const ORG_KIND_TO_PLACE_KIND = {
  VET: 'VET',
  SHELTER: 'SHELTER',
  ASSOCIATION: 'SHELTER',
  MUNICIPAL_KENNEL: 'KENNEL',
} as const satisfies Record<OrganizationKind, PlaceKind>;

/**
 * Which (mapped) organization kinds stand for an OSM place of each kind when they are within
 * the duplicate radius: the OSM row is then left out. A vet only for a vet; a generic shelter
 * for a shelter/association or a municipal kennel (often the same kennel tagged without its
 * official name); an official kennel only for a municipal kennel — an association next to the
 * municipal kennel must never hide it.
 */
export const ORG_KINDS_HIDING_OSM = {
  VET: ['VET'],
  SHELTER: ['SHELTER', 'KENNEL'],
  KENNEL: ['KENNEL'],
} as const satisfies Record<PlaceKind, readonly PlaceKind[]>;

export function orgHidesOsmPlace(orgKind: PlaceKind, osmKind: PlaceKind): boolean {
  return (ORG_KINDS_HIDING_OSM[osmKind] as readonly PlaceKind[]).includes(orgKind);
}

/** `GET /places/nearby`. Whole-km radius, like every other nearby query. */
export const nearbyPlacesQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce
    .number()
    .int()
    .min(PLACES_RADIUS_KM.min)
    .max(PLACES_RADIUS_KM.max)
    .default(PLACES_RADIUS_KM.default),
  kind: z.enum(PLACE_KINDS).optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(PLACES_LIMIT.max).default(PLACES_LIMIT.default),
});
export type NearbyPlacesQuery = z.input<typeof nearbyPlacesQuerySchema>;

/** The verified organization behind an `ORG` item (badge, logo and link to its profile). */
export const placeOrgRefSchema = orgRefSchema.extend({
  id: z.uuid(),
  logo: photoSchema.nullable(),
  verified: z.literal(true),
});
export type PlaceOrgRef = z.infer<typeof placeOrgRefSchema>;

/**
 * One nearby place. `id` is the Place's or the Organization's; `kind` is the mapped place kind
 * (an `ORG` item shows `org.kind` in the UI). Public business data: the point is exact.
 */
export const nearbyPlaceSchema = z
  .object({
    id: z.uuid(),
    source: z.enum(PLACE_SOURCES),
    kind: z.enum(PLACE_KINDS),
    name: z.string(),
    /** Null only for OSM places without an address. */
    addressText: z.string().nullable(),
    location: latLngSchema,
    /** Null only for OSM places without a phone. */
    phone: z.string().nullable(),
    website: z.string().nullable(),
    /** Free text (OSM `opening_hours` as tagged, or the organization's own text). */
    openingHours: z.string().nullable(),
    /** One decimal. */
    distanceKm: z.number(),
    /** Set exactly on `ORG` items. */
    org: placeOrgRefSchema.nullable(),
  })
  .superRefine((place, ctx) => {
    if ((place.source === 'ORG') !== (place.org !== null)) {
      ctx.addIssue({ code: 'custom', path: ['org'], message: 'org is set exactly on ORG items' });
    }
    if (place.source === 'ORG' && (place.addressText === null || place.phone === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['source'],
        message: 'organizations have an address and phone',
      });
    }
  });
export type NearbyPlace = z.infer<typeof nearbyPlaceSchema>;
export const nearbyPlacePageSchema = cursorPageSchema(nearbyPlaceSchema);
export type NearbyPlacePage = z.infer<typeof nearbyPlacePageSchema>;
