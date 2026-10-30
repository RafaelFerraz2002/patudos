import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type NearbyPlace,
  type NearbyPlacePage,
  ORGANIZATION_KINDS,
  type OrganizationKind,
  PLACE_KINDS,
  PLACE_SOURCES,
  type PlaceKind,
  type PlaceOrgRef,
  type PlaceSource,
  PLACES_LIMIT,
  PLACES_RADIUS_KM,
} from '@patudos/shared';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { CursorPageDto } from '../../common/pagination/cursor.js';
import { PhotoDto } from '../../media/photo.mapper.js';
import { LatLngDto } from '../../posts/dto/post.dto.js';

/**
 * Mirrors `nearbyPlacesQuerySchema`. Its own class (not NearbyFeedQueryDto): the default
 * radius (25 km) and page size (5) are the guidance's, not the feeds'.
 */
/**
 * A query-string number; empty or blank stays missing (`Number('')` would be 0 → (0, 0)).
 * Reads the raw value from `obj`: the implicit conversion has already turned '' into 0.
 */
const QueryNumber = () =>
  Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
    const raw = obj[key];
    if (raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
      return undefined;
    }
    return Number(raw);
  });

export class NearbyPlacesQueryDto {
  @ApiProperty({ example: 41.1579, minimum: -90, maximum: 90 })
  @QueryNumber()
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @ApiProperty({ example: -8.6291, minimum: -180, maximum: 180 })
  @QueryNumber()
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @ApiPropertyOptional({
    type: 'integer',
    description: 'Whole km only, like every nearby query',
    default: PLACES_RADIUS_KM.default,
    minimum: PLACES_RADIUS_KM.min,
    maximum: PLACES_RADIUS_KM.max,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(PLACES_RADIUS_KM.min)
  @Max(PLACES_RADIUS_KM.max)
  radiusKm: number = PLACES_RADIUS_KM.default;

  @ApiPropertyOptional({
    enum: PLACE_KINDS,
    description:
      'Filters on the mapped kind: SHELTER includes associations, KENNEL municipal kennels',
  })
  @IsOptional()
  @IsIn(PLACE_KINDS)
  kind?: PlaceKind;

  @ApiPropertyOptional({ description: 'Opaque cursor from the previous page' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    type: 'integer',
    default: PLACES_LIMIT.default,
    minimum: 1,
    maximum: PLACES_LIMIT.max,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PLACES_LIMIT.max)
  limit: number = PLACES_LIMIT.default;
}

/** The verified organization behind an ORG item. Never its NIF, user, email or review state. */
export class PlaceOrgRefDto implements PlaceOrgRef {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() publicSlug!: string;
  @ApiProperty({ enum: ORGANIZATION_KINDS }) kind!: OrganizationKind;
  @ApiProperty() name!: string;
  @ApiProperty({ type: PhotoDto, nullable: true }) logo!: PhotoDto | null;
  @ApiProperty({ type: Boolean, description: 'Always true' })
  verified!: true;
}

export class NearbyPlaceDto implements NearbyPlace {
  @ApiProperty({
    format: 'uuid',
    description: "The Place's id (OSM) or the Organization's (ORG)",
  })
  id!: string;
  @ApiProperty({ enum: PLACE_SOURCES }) source!: PlaceSource;
  @ApiProperty({
    enum: PLACE_KINDS,
    description: "Mapped kind; an ORG item's own kind is org.kind",
  })
  kind!: PlaceKind;
  @ApiProperty() name!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Null only for OSM places without an address',
  })
  addressText!: string | null;
  @ApiProperty({
    type: LatLngDto,
    description: 'Exact (a business, public on purpose)',
  })
  location!: LatLngDto;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Null only for OSM places without a phone',
  })
  phone!: string | null;
  @ApiProperty({ nullable: true, type: String }) website!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Free text' })
  openingHours!: string | null;
  @ApiProperty({ description: 'km, one decimal' }) distanceKm!: number;
  @ApiProperty({
    type: PlaceOrgRefDto,
    nullable: true,
    description: 'Set exactly on ORG items',
  })
  org!: PlaceOrgRefDto | null;
}

export class NearbyPlacePageDto
  extends CursorPageDto<NearbyPlaceDto>
  implements NearbyPlacePage
{
  @ApiProperty({ type: [NearbyPlaceDto] })
  declare items: NearbyPlaceDto[];
}
