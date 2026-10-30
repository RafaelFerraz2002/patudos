import { Injectable } from '@nestjs/common';
import { ORG_KIND_TO_PLACE_KIND } from '@patudos/shared';
import { metresToKm1 } from '../common/geo.js';
import { type PublicOrganizationDto } from '../organizations/dto/organization.dto.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BlocksService } from '../social/blocks.service.js';
import {
  type NearbyPlaceDto,
  type NearbyPlacePageDto,
  type NearbyPlacesQueryDto,
} from './dto/places.dto.js';
import { decodePlaceCursor, encodePlaceCursor } from './place-cursor.js';
import {
  type PlaceNearbyHit,
  PlacesGeoRepository,
} from './places.geo.repository.js';

/**
 * Found-animal guidance: vets, shelters and municipal kennels near a point. OpenStreetMap
 * places (imported by hand into `Place`) and public organizations, merged and ranked in one
 * query (places.geo.repository.ts); organizations are never copied into `Place`.
 */
@Injectable()
export class PlacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: PlacesGeoRepository,
    private readonly organizations: OrganizationsService,
    private readonly blocks: BlocksService,
  ) {}

  /** Nearest first; with a session, organizations blocked either way are left out. */
  async nearby(
    query: NearbyPlacesQueryDto,
    viewerId: string | null,
  ): Promise<NearbyPlacePageDto> {
    const hits = await this.geo.nearby({
      point: { lat: query.lat, lng: query.lng },
      radiusKm: query.radiusKm,
      kind: query.kind ?? null,
      hiddenUserIds: await this.blocks.hiddenUserIds(viewerId),
      cursor: decodePlaceCursor(query.cursor),
      take: query.limit + 1,
    });
    const page = hits.slice(0, query.limit);
    const idsOf = (source: PlaceNearbyHit['source']) =>
      page.filter((h) => h.source === source).map((h) => h.id);

    const [places, orgs] = await Promise.all([
      this.prisma.place.findMany({ where: { id: { in: idsOf('OSM') } } }),
      this.organizations.publicSummariesByIds(idsOf('ORG')),
    ]);
    const placeById = new Map(places.map((p) => [p.id, p]));
    const orgById = new Map(orgs.map((o) => [o.id, o]));

    // A row deleted (or an organization suspended) between the two reads is skipped.
    const items = page.flatMap((hit): NearbyPlaceDto[] => {
      const distanceKm = metresToKm1(hit.distanceM);
      if (hit.source === 'ORG') {
        const org = orgById.get(hit.id);
        return org ? [toOrgItem(org, distanceKm)] : [];
      }
      const place = placeById.get(hit.id);
      if (!place) return [];
      return [
        {
          id: place.id,
          source: 'OSM',
          kind: place.kind,
          name: place.name,
          addressText: place.addressText,
          location: hit.location,
          phone: place.phone,
          website: place.website,
          openingHours: place.openingHours,
          distanceKm,
          org: null,
        },
      ];
    });
    const last = page[page.length - 1];
    return {
      items,
      nextCursor:
        hits.length > query.limit && last
          ? encodePlaceCursor({
              distanceM: last.distanceM,
              source: last.source,
              id: last.id,
            })
          : null,
    };
  }
}

/** A public organization as a place: the profile's own fields, its badge reference in `org`. */
function toOrgItem(
  org: PublicOrganizationDto,
  distanceKm: number,
): NearbyPlaceDto {
  return {
    id: org.id,
    source: 'ORG',
    kind: ORG_KIND_TO_PLACE_KIND[org.kind],
    name: org.name,
    addressText: org.addressText,
    location: org.location,
    phone: org.phone,
    website: org.website,
    openingHours: org.openingHours,
    distanceKm,
    org: {
      id: org.id,
      publicSlug: org.publicSlug,
      kind: org.kind,
      name: org.name,
      logo: org.logo,
      verified: true,
    },
  };
}
