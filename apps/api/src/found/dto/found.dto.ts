import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  COLORS,
  CUSTODY,
  type Color,
  type Custody,
  FOUND_MAX_PHOTOS,
  FOUND_NOTE_MAX,
  FOUND_REPORT_STATUS,
  type FoundReport,
  type FoundReportStatus,
  SEX,
  SIZE,
  SPECIES,
  type Sex,
  type Size,
  type Species,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { IsIsoUtc } from '../../alerts/dto/alert.dto.js';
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
import { OrgRefDto, PublicUserDto } from '../../users/dto/user.dto.js';

/** Statuses a report can be moved to (from OPEN only). */
export const FOUND_RESOLVED_STATUS = ['REUNITED', 'CLOSED'] as const;
export type FoundResolvedStatus = (typeof FOUND_RESOLVED_STATUS)[number];

// ---------- output ----------

export class FoundReportDto implements FoundReport {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: FOUND_REPORT_STATUS }) status!: FoundReportStatus;
  @ApiProperty({ enum: SPECIES }) species!: Species;
  @ApiProperty({ enum: SIZE }) size!: Size;
  @ApiProperty({ enum: COLORS, isArray: true }) colors!: Color[];
  @ApiProperty({ enum: SEX }) sex!: Sex;
  @ApiProperty({ enum: CUSTODY }) custody!: Custody;
  @ApiProperty({ nullable: true, type: String }) note!: string | null;
  @ApiProperty({
    type: LatLngDto,
    description:
      'Exact for the reporter and for the owner of an ACTIVE matched alert once the reporter has replied in their chat; fuzzed 100–300 m otherwise (approximate: true)',
  })
  location!: LatLngDto;
  @ApiProperty() approximate!: boolean;
  @ApiProperty() foundAt!: string;
  @ApiProperty({ type: [PhotoDto] }) photos!: PhotoDto[];
  @ApiProperty({ type: PublicUserDto }) reporter!: PublicUserDto;
  @ApiProperty({
    type: OrgRefDto,
    nullable: true,
    description:
      'The verified organization holding the animal ("Está em …"): the reporter is a public organization and custody is WITH_ME; else null',
  })
  heldAt!: OrgRefDto | null;
  @ApiProperty() isMine!: boolean;
  @ApiProperty({
    description: 'Non-dismissed matches; 0 unless you reported it',
  })
  matchesCount!: number;
  @ApiProperty({ nullable: true, type: String }) resolvedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiPropertyOptional({ description: 'Only on the nearby list; km (0.1)' })
  distanceKm?: number;
}

export class FoundReportPageDto extends CursorPageDto<FoundReportDto> {
  @ApiProperty({ type: [FoundReportDto] }) declare items: FoundReportDto[];
}

// ---------- input ----------

/** Mirrors `createFoundReportBodySchema`. */
export class CreateFoundReportDto {
  @ApiProperty({ enum: SPECIES })
  @IsIn(SPECIES)
  species!: Species;

  @ApiProperty({ enum: SIZE })
  @IsIn(SIZE)
  size!: Size;

  @ApiProperty({ enum: COLORS, isArray: true, minItems: 1, maxItems: 4 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsIn(COLORS, { each: true })
  colors!: Color[];

  @ApiProperty({ enum: SEX })
  @IsIn(SEX)
  sex!: Sex;

  @ApiProperty({ enum: CUSTODY })
  @IsIn(CUSTODY)
  custody!: Custody;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: FOUND_NOTE_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(FOUND_NOTE_MAX)
  note?: string | null;

  @ApiProperty({
    type: LatLngDto,
    description:
      'Exact point; stored as is and shown fuzzed 100–300 m to everyone but you and matched owners',
  })
  @ValidateNested()
  @Type(() => LatLngDto)
  location!: LatLngDto;

  @ApiProperty({ example: '2026-09-26T08:30:00.000Z' })
  @IsIsoUtc()
  foundAt!: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: FOUND_MAX_PHOTOS,
    default: [],
    description: 'READY photos you uploaded; order = display order',
  })
  @whenDefined()
  @IsArray()
  @ArrayMaxSize(FOUND_MAX_PHOTOS)
  @IsUUID(undefined, { each: true })
  photoIds: string[] = [];
}

/** Mirrors `updateFoundReportBodySchema`. Only OPEN reports can be updated. */
export class UpdateFoundReportDto {
  @ApiPropertyOptional({
    enum: FOUND_RESOLVED_STATUS,
    description: 'Resolves the report (sets resolvedAt)',
  })
  @whenDefined()
  @IsIn(FOUND_RESOLVED_STATUS)
  status?: FoundResolvedStatus;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: FOUND_NOTE_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(FOUND_NOTE_MAX)
  note?: string | null;
}

/** Mirrors `nearbyQuerySchema` (same shape as the nearby alerts list). */
export class NearbyFoundQueryDto extends NearbyFeedQueryDto {}

export class MyFoundReportsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    enum: FOUND_REPORT_STATUS,
    description: 'All statuses when omitted',
  })
  @IsOptional()
  @IsIn(FOUND_REPORT_STATUS)
  status?: FoundReportStatus;
}
