import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ALERT_DESCRIPTION_MAX,
  ALERT_REWARD_MAX_CENTS,
  ALERT_STATUS,
  type Alert,
  type AlertStatus,
  COLORS,
  type Color,
  SEX,
  SIZE,
  SPECIES,
  type Sex,
  type Size,
  type Species,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BreedDto } from '../../animals/dto/animal.dto.js';
import {
  CursorPageDto,
  CursorQueryDto,
} from '../../common/pagination/cursor.js';
import { PhotoDto } from '../../media/photo.mapper.js';
import {
  LatLngDto,
  NearbyFeedQueryDto,
  trim,
  whenDefined,
  whenPresent,
} from '../../posts/dto/post.dto.js';
import { PublicUserDto } from '../../users/dto/user.dto.js';

/** Mirrors `z.iso.datetime()`: a strict ISO 8601 timestamp in UTC (`…Z`). */
export const IsIsoUtc = () =>
  applyDecorators(
    IsISO8601({ strict: true }),
    Matches(/Z$/, { message: '$property must be a UTC timestamp ending in Z' }),
  );

/** Longest REUNION caption (same as `markAlertFoundBodySchema`). */
export const REUNION_CAPTION_MAX = 2000;

// ---------- output ----------

export class AlertAnimalDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SPECIES }) species!: Species;
  @ApiProperty({ type: BreedDto, nullable: true }) breed!: BreedDto | null;
  @ApiProperty({ enum: SEX }) sex!: Sex;
  @ApiProperty({ enum: SIZE }) size!: Size;
  @ApiProperty({ enum: COLORS, isArray: true }) colors!: Color[];
  @ApiProperty({ nullable: true, type: String })
  distinctiveMarks!: string | null;
  @ApiProperty() publicSlug!: string;
}

export class AlertDto implements Alert {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() publicSlug!: string;
  @ApiProperty({ enum: ALERT_STATUS }) status!: AlertStatus;
  @ApiProperty() lastSeenAt!: string;
  @ApiProperty({
    type: LatLngDto,
    nullable: true,
    description:
      'Exact by design (PLAN §2); the form warns the owner. Null for non-owners once resolved',
  })
  lastSeenLocation!: LatLngDto | null;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Null when none, and for non-owners once resolved',
  })
  rewardCents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Owner only: people nearby told when the alert went out; null for others and until then',
  })
  notifiedCount!: number | null;
  @ApiProperty({ type: AlertAnimalDto }) animal!: AlertAnimalDto;
  @ApiProperty({ type: [PhotoDto] }) photos!: PhotoDto[];
  @ApiProperty({ type: PublicUserDto }) owner!: PublicUserDto;
  @ApiProperty() sightingsCount!: number;
  @ApiProperty({ description: 'Non-dismissed matches; 0 unless you own it' })
  matchesCount!: number;
  @ApiProperty() isMine!: boolean;
  @ApiProperty({ example: 'https://patudos.pt/a/bolinhas-k3j9x2' })
  shareUrl!: string;
  @ApiProperty({ nullable: true, type: String }) resolvedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiPropertyOptional({ description: 'Only on the nearby list; km (0.1)' })
  distanceKm?: number;
}

export class AlertPageDto extends CursorPageDto<AlertDto> {
  @ApiProperty({ type: [AlertDto] }) declare items: AlertDto[];
}

export class MarkAlertFoundResponseDto {
  @ApiProperty({ type: AlertDto }) alert!: AlertDto;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' })
  reunionPostId!: string | null;
}

// ---------- input ----------

/** Mirrors `createAlertBodySchema`. */
export class CreateAlertDto {
  @ApiProperty({ format: 'uuid', description: 'One of your animals' })
  @IsUUID()
  animalId!: string;

  @ApiProperty({ example: '2026-09-26T08:30:00.000Z' })
  @IsIsoUtc()
  lastSeenAt!: string;

  @ApiProperty({ type: LatLngDto, description: 'Stored and shown exactly' })
  @ValidateNested()
  @Type(() => LatLngDto)
  lastSeenLocation!: LatLngDto;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ALERT_DESCRIPTION_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ALERT_DESCRIPTION_MAX)
  description?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 0,
    maximum: ALERT_REWARD_MAX_CENTS,
  })
  @whenPresent()
  @IsInt()
  @Min(0)
  @Max(ALERT_REWARD_MAX_CENTS)
  rewardCents?: number | null;
}

/** Mirrors `updateAlertBodySchema`: every field optional; null clears description/reward. */
export class UpdateAlertDto {
  @ApiPropertyOptional()
  @whenDefined()
  @IsIsoUtc()
  lastSeenAt?: string;

  @ApiPropertyOptional({ type: LatLngDto })
  @whenDefined()
  @ValidateNested()
  @Type(() => LatLngDto)
  lastSeenLocation?: LatLngDto;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ALERT_DESCRIPTION_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ALERT_DESCRIPTION_MAX)
  description?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 0,
    maximum: ALERT_REWARD_MAX_CENTS,
  })
  @whenPresent()
  @IsInt()
  @Min(0)
  @Max(ALERT_REWARD_MAX_CENTS)
  rewardCents?: number | null;
}

/** Mirrors `markAlertFoundBodySchema`. */
export class MarkAlertFoundDto {
  @ApiPropertyOptional({
    default: false,
    description: 'Publish a REUNION post with the alert photos',
  })
  @whenDefined()
  @IsBoolean()
  createPost: boolean = false;

  @ApiPropertyOptional({ maxLength: REUNION_CAPTION_MAX })
  @whenDefined()
  @trim()
  @IsString()
  @MaxLength(REUNION_CAPTION_MAX)
  caption?: string;
}

/** Mirrors `nearbyQuerySchema` (same shape as the nearby posts feed). */
export class NearbyAlertsQueryDto extends NearbyFeedQueryDto {}

export class MyAlertsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    enum: ALERT_STATUS,
    description: 'All statuses when omitted',
  })
  @IsOptional()
  @IsIn(ALERT_STATUS)
  status?: AlertStatus;
}
