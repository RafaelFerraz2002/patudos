import { Injectable } from '@nestjs/common';
import { MAP_MAX_ITEMS, MAP_MAX_ORGS } from '@patudos/shared';
import { parseStoredVariants } from '../media/photo.mapper.js';
import { BlocksService } from '../social/blocks.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  type MapItemDto,
  type MapQueryDto,
  type MapResponseDto,
} from './dto/map.dto.js';
import { MapGeoRepository, type MapRow } from './map.geo.repository.js';
import { parseBbox, parseMapTypes, resolveSince } from './map-query.js';

@Injectable()
export class MapService {
  constructor(
    private readonly geo: MapGeoRepository,
    private readonly blocks: BlocksService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Pins inside the bbox for `viewerId` (null = anonymous): alerts, found reports and
   * sightings newest first (at most MAP_MAX_ITEMS), then the ORG layer (at most
   * MAP_MAX_ORGS). `truncated` when either layer was cut.
   */
  async items(
    query: MapQueryDto,
    viewerId: string | null,
  ): Promise<MapResponseDto> {
    const bbox = parseBbox(query.bbox);
    const types = parseMapTypes(query.types);
    const hiddenUserIds = await this.blocks.hiddenUserIds(viewerId);
    const animalTypes = types.filter((t) => t !== 'ORG');
    const [rows, orgs] = await Promise.all([
      animalTypes.length
        ? this.geo.items({
            bbox,
            types: animalTypes,
            species: query.species ?? null,
            since: resolveSince(query.since, new Date()),
            hiddenUserIds,
          })
        : [],
      types.includes('ORG') ? this.geo.orgs({ bbox, hiddenUserIds }) : [],
    ]);
    return {
      items: [
        ...rows.slice(0, MAP_MAX_ITEMS),
        ...orgs.slice(0, MAP_MAX_ORGS),
      ].map((r) => this.toDto(r)),
      truncated: rows.length > MAP_MAX_ITEMS || orgs.length > MAP_MAX_ORGS,
    };
  }

  private toDto(row: MapRow): MapItemDto {
    const thumb = parseStoredVariants(row.variants)?.thumb;
    return {
      type: row.type,
      id: row.id,
      lat: row.lat,
      lng: row.lng,
      species: row.species,
      title: row.title,
      thumb: thumb
        ? {
            url: this.storage.publicUrl(thumb.key),
            width: thumb.width,
            height: thumb.height,
          }
        : null,
      at: row.at.toISOString(),
      alertId: row.alertId,
      orgKind: row.orgKind,
      slug: row.slug,
    };
  }
}
