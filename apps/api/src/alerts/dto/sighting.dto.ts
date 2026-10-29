import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  SIGHTING_KIND,
  SIGHTING_NOTE_MAX,
  type Sighting,
  type SightingKind,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  CursorPageDto,
  CursorQueryDto,
} from '../../common/pagination/cursor.js';
import { PhotoDto } from '../../media/photo.mapper.js';
import { LatLngDto, trim, whenPresent } from '../../posts/dto/post.dto.js';
import { PublicUserDto } from '../../users/dto/user.dto.js';
import { IsIsoUtc } from './alert.dto.js';

export const SIGHTING_ORDERS = ['createdAt', 'seenAt'] as const;
export type SightingOrder = (typeof SIGHTING_ORDERS)[number];

// ---------- output ----------

export class SightingDto implements Sighting {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) alertId!: string;
  @ApiProperty({ enum: SIGHTING_KIND }) kind!: SightingKind;
  @ApiProperty() seenAt!: string;
  @ApiProperty({
    type: LatLngDto,
    description:
      'Exact for the alert owner; fuzzed 100–300 m for everyone else (approximate: true)',
  })
  location!: LatLngDto;
  @ApiProperty() approximate!: boolean;
  @ApiProperty({
    description:
      "false: sent without a location; `location` is the alert's last-seen point (placeholder, never drawn)",
  })
  locationProvided!: boolean;
  @ApiProperty({ nullable: true, type: String }) note!: string | null;
  @ApiProperty({ type: PhotoDto, nullable: true }) photo!: PhotoDto | null;
  @ApiProperty({
    type: PublicUserDto,
    nullable: true,
    description: 'null = anonymous (web)',
  })
  reporter!: PublicUserDto | null;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Only present for the alert owner',
  })
  contactPhone?: string | null;
  @ApiProperty() createdAt!: string;
}

export class SightingPageDto extends CursorPageDto<SightingDto> {
  @ApiProperty({ type: [SightingDto] }) declare items: SightingDto[];
}

// ---------- input ----------

/** Mirrors `createSightingBodySchema`. */
export class CreateSightingDto {
  @ApiProperty({ example: '2026-09-26T08:30:00.000Z' })
  @IsIsoUtc()
  seenAt!: string;

  @ApiProperty({
    type: LatLngDto,
    description: 'Exact point; only the alert owner sees it',
  })
  @ValidateNested()
  @Type(() => LatLngDto)
  location!: LatLngDto;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: SIGHTING_NOTE_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(SIGHTING_NOTE_MAX)
  note?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'A READY photo you uploaded',
  })
  @whenPresent()
  @IsUUID()
  photoId?: string | null;
}

export class SightingsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    enum: SIGHTING_ORDERS,
    default: 'createdAt',
    description:
      'createdAt: newest first, paginated. seenAt: the latest 500 by seenAt, oldest first (trail), nextCursor always null',
  })
  @IsOptional()
  @IsIn(SIGHTING_ORDERS)
  order: SightingOrder = 'createdAt';
}
