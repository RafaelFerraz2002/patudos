import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  MAP_ITEM_TYPES,
  type MapItem,
  type MapItemType,
  ORGANIZATION_KINDS,
  type OrganizationKind,
  SPECIES,
  type Species,
} from '@patudos/shared';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { IsIsoUtc } from '../../alerts/dto/alert.dto.js';
import { PhotoVariantDto } from '../../media/photo.mapper.js';
import { MAP_DEFAULT_SINCE_DAYS, MAP_MAX_SPAN_DEG } from '../map-query.js';

// ---------- input ----------

/** Mirrors `mapQuerySchema`; bbox and types are parsed in map-query.ts. */
export class MapQueryDto {
  @ApiProperty({
    example: '-8.70,41.10,-8.50,41.25',
    description: `minLng,minLat,maxLng,maxLat — at most ${MAP_MAX_SPAN_DEG}° on each axis`,
  })
  @IsString()
  bbox!: string;

  @ApiPropertyOptional({
    enum: SPECIES,
    description:
      'Alerts, found reports and sightings only; ORG items ignore it',
  })
  @IsOptional()
  @IsIn(SPECIES)
  species?: Species;

  @ApiPropertyOptional({
    example: 'ALERT,SIGHTING',
    description: `Comma-separated subset of ${MAP_ITEM_TYPES.join(', ')} (default: all)`,
  })
  @IsOptional()
  @IsString()
  types?: string;

  @ApiPropertyOptional({
    example: '2026-09-01T00:00:00.000Z',
    description: `Only found reports and sightings at or after this time (default: ${MAP_DEFAULT_SINCE_DAYS} days ago); ACTIVE alerts and ORG items always show, however long ago the animal was last seen`,
  })
  @IsOptional()
  @IsIsoUtc()
  since?: string;
}

// ---------- output ----------

export class MapItemDto implements MapItem {
  @ApiProperty({ enum: MAP_ITEM_TYPES }) type!: MapItemType;
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    description:
      'Alerts: the last-seen point. Found reports and sightings: the public (fuzzed) point. ORG: the exact (public) address',
  })
  lat!: number;
  @ApiProperty() lng!: number;
  @ApiProperty({
    enum: SPECIES,
    nullable: true,
    type: String,
    description: 'Null only on ORG items',
  })
  species!: Species | null;
  @ApiProperty({
    description:
      'Alerts and sightings: the animal name. Found reports: the species code (client translates). ORG: the organization name',
  })
  title!: string;
  @ApiProperty({ type: PhotoVariantDto, nullable: true })
  thumb!: PhotoVariantDto | null;
  @ApiProperty({
    description:
      'lastSeenAt (alerts), foundAt (found reports), seenAt (sightings), verifiedAt (ORG)',
  })
  at!: string;
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'The alert (ALERT and SIGHTING items); null for found reports',
  })
  alertId!: string | null;
  @ApiProperty({
    enum: ORGANIZATION_KINDS,
    nullable: true,
    type: String,
    description: 'ORG items only',
  })
  orgKind!: OrganizationKind | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: "ORG items only: the organization's public slug",
  })
  slug!: string | null;
}

export class MapResponseDto {
  @ApiProperty({ type: [MapItemDto] }) items!: MapItemDto[];
  @ApiProperty({
    description:
      'More items matched than returned in some layer (zoom in to see them all)',
  })
  truncated!: boolean;
}
