import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  HEALTH_ENTRY_TYPES,
  HEALTH_NOTES_MAX,
  HEALTH_TITLE_MAX,
  HEALTH_WEIGHT_KG,
  type HealthEntry,
  type HealthEntryType,
  SPECIES,
  type Species,
  type UpcomingHealthItem,
} from '@patudos/shared';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';
import {
  CursorPageDto,
  CursorQueryDto,
} from '../../common/pagination/cursor.js';
import { PhotoDto } from '../../media/photo.mapper.js';

/**
 * Input DTOs check JSON types only. Every rule of an entry (per type, ranges, lengths, dates)
 * lives in `healthEntryIssues` (shared) and runs in the service on the full — on PATCH, merged —
 * entry, so the API and the app form answer with the same codes (decision 145).
 */
const optionalNullable = () =>
  ValidateIf((_, v) => v !== undefined && v !== null);
/** Trims; a blank string is "no value" (null). */
const trimToNull = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? value.trim() || null : value,
  );
const DATE_EXAMPLE = '2026-11-06';

export class CreateHealthEntryDto {
  @ApiProperty({ enum: HEALTH_ENTRY_TYPES })
  @IsIn(HEALTH_ENTRY_TYPES)
  type!: HealthEntryType;

  @ApiProperty({
    example: DATE_EXAMPLE,
    description:
      'Calendar day it happened (YYYY-MM-DD), up to today + 1 (Lisbon)',
  })
  @IsString()
  date!: string;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: HEALTH_TITLE_MAX,
    example: 'Raiva',
    description:
      'Vaccine, product, reason or medicine. Required except for WEIGHT (must be empty)',
  })
  @optionalNullable()
  @trimToNull()
  @IsString()
  title?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    minimum: HEALTH_WEIGHT_KG.min,
    maximum: HEALTH_WEIGHT_KG.max,
    example: 12.4,
    description: 'WEIGHT only (required there); at most 2 decimals',
  })
  @optionalNullable()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  weightKg?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: HEALTH_NOTES_MAX })
  @optionalNullable()
  @trimToNull()
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: '2027-11-06',
    description:
      'Next one due (YYYY-MM-DD): after `date`, at most 10 years later; never for WEIGHT',
  })
  @optionalNullable()
  @IsString()
  nextDueAt?: string | null;
}

/** No `type`: it never changes (an unknown property is dropped by the ValidationPipe). */
export class UpdateHealthEntryDto {
  @ApiPropertyOptional({ example: DATE_EXAMPLE })
  @IsOptional()
  @IsString()
  date?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: HEALTH_TITLE_MAX })
  @optionalNullable()
  @trimToNull()
  @IsString()
  title?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @optionalNullable()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  weightKg?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: HEALTH_NOTES_MAX })
  @optionalNullable()
  @trimToNull()
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'null = "Já não é preciso" (no next one)',
  })
  @optionalNullable()
  @IsString()
  nextDueAt?: string | null;
}

export class HealthEntriesQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    enum: HEALTH_ENTRY_TYPES,
    isArray: true,
    description: 'Repeat to filter by several types (?type=A&type=B)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || Array.isArray(value) ? value : [value],
  )
  @IsArray()
  @IsIn(HEALTH_ENTRY_TYPES, { each: true })
  type?: HealthEntryType[];
}

export class UpcomingHealthQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only this animal (must be yours: 404 ANIMAL_NOT_FOUND otherwise)',
  })
  @IsOptional()
  @IsString()
  animalId?: string;
}

export class HealthEntryDto implements HealthEntry {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) animalId!: string;
  @ApiProperty({ enum: HEALTH_ENTRY_TYPES }) type!: HealthEntryType;
  @ApiProperty({ example: DATE_EXAMPLE }) date!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Null only for WEIGHT',
  })
  title!: string | null;
  @ApiProperty({ nullable: true, type: Number }) weightKg!: number | null;
  @ApiProperty({ nullable: true, type: String }) notes!: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2027-11-06' })
  nextDueAt!: string | null;
  @ApiProperty({
    description:
      'Has a nextDueAt and is the latest entry of its series (the next one is still to do)',
  })
  pending!: boolean;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class HealthEntryPageDto extends CursorPageDto<HealthEntryDto> {
  @ApiProperty({ type: [HealthEntryDto] }) declare items: HealthEntryDto[];
}

export class HealthAnimalRefDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SPECIES }) species!: Species;
  @ApiProperty({ type: PhotoDto, nullable: true }) photo!: PhotoDto | null;
}

export class UpcomingHealthItemDto
  extends HealthEntryDto
  implements UpcomingHealthItem
{
  @ApiProperty({ type: HealthAnimalRefDto }) animal!: HealthAnimalRefDto;
}

export class UpcomingHealthPageDto extends CursorPageDto<UpcomingHealthItemDto> {
  @ApiProperty({ type: [UpcomingHealthItemDto] })
  declare items: UpcomingHealthItemDto[];
}
