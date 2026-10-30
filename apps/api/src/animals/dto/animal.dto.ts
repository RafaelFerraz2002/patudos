import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type AnimalActiveAlert,
  ANIMAL_MAX_PHOTOS,
  BIRTH_PRECISION,
  type Breed,
  COLORS,
  type Color,
  type OwnerAnimal,
  type PublicAnimal,
  SEX,
  SIZE,
  SPECIES,
  type Sex,
  type Size,
  type Species,
} from '@patudos/shared';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  registerDecorator,
  type ValidationOptions,
} from 'class-validator';
import { PhotoDto } from '../../media/photo.mapper.js';
import { PublicUserDto } from '../../users/dto/user.dto.js';

export type BirthPrecision = (typeof BIRTH_PRECISION)[number];

// ---------- output ----------

export class BreedDto implements Breed {
  @ApiProperty() id!: number;
  @ApiProperty({ enum: SPECIES }) species!: Species;
  @ApiProperty({ example: 'Cão de Água Português' }) namePt!: string;
  @ApiProperty({ example: 'Portuguese Water Dog' }) nameEn!: string;
}

/** Mirrors `animalActiveAlertSchema`: never the last-seen point. */
export class AnimalActiveAlertDto implements AnimalActiveAlert {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() publicSlug!: string;
  @ApiProperty() lastSeenAt!: string;
}

export class PublicAnimalDto implements PublicAnimal {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SPECIES }) species!: Species;
  @ApiProperty({ type: BreedDto, nullable: true }) breed!: BreedDto | null;
  @ApiProperty({ enum: SEX }) sex!: Sex;
  @ApiProperty({ nullable: true, type: String, example: '2021-05-01' })
  birthDate!: string | null;
  @ApiProperty({ enum: BIRTH_PRECISION, nullable: true })
  birthPrecision!: BirthPrecision | null;
  @ApiProperty({ enum: SIZE }) size!: Size;
  @ApiProperty({ enum: COLORS, isArray: true }) colors!: Color[];
  @ApiProperty({ nullable: true, type: String })
  distinctiveMarks!: string | null;
  @ApiProperty({ nullable: true, type: Boolean }) neutered!: boolean | null;
  @ApiProperty() publicSlug!: string;
  @ApiProperty({ type: [PhotoDto] }) photos!: PhotoDto[];
  @ApiProperty({ type: PublicUserDto }) owner!: PublicUserDto;
  @ApiProperty() followersCount!: number;
  @ApiProperty() postsCount!: number;
  @ApiProperty() followedByMe!: boolean;
  @ApiProperty({
    type: AnimalActiveAlertDto,
    nullable: true,
    description: 'The ACTIVE lost alert, if any (no location)',
  })
  activeAlert!: AnimalActiveAlertDto | null;
  @ApiProperty() createdAt!: string;
}

/** Owner-only view: the only place `microchip` and `qrToken` are ever serialized. */
export class OwnerAnimalDto extends PublicAnimalDto implements OwnerAnimal {
  @ApiProperty({ nullable: true, type: String, example: '620098100123456' })
  microchip!: string | null;
  @ApiProperty() qrToken!: string;
}

// ---------- input ----------

const trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** Runs the validators only when a value was sent (undefined and null both skip). */
const whenPresent = () =>
  ValidateIf((_, v: unknown) => v !== undefined && v !== null);
/** Runs the validators unless the key is absent; null is validated (and rejected). */
const whenDefined = () => ValidateIf((_, v: unknown) => v !== undefined);

/** Calendar date as YYYY-MM-DD that really exists (mirrors zod's `z.iso.date()`). */
function IsIsoDate(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isIsoDate',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isValidIsoDate(value),
        defaultMessage: () =>
          `${propertyName} must be a valid date in the format YYYY-MM-DD`,
      },
    });
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export class CreateAnimalDto {
  @ApiProperty({ example: 'Bolinhas', minLength: 1, maxLength: 40 })
  @trim()
  @IsString()
  @Length(1, 40)
  name!: string;

  @ApiProperty({ enum: SPECIES })
  @IsIn(SPECIES)
  species!: Species;

  @ApiPropertyOptional({ nullable: true, type: Number })
  @whenPresent()
  @IsInt()
  @IsPositive()
  breedId?: number | null;

  @ApiProperty({ enum: SEX })
  @IsIn(SEX)
  sex!: Sex;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '2021-05-01',
    description: 'YYYY-MM-DD; birthPrecision says how much of it is meaningful',
  })
  @whenPresent()
  @IsIsoDate()
  birthDate?: string | null;

  @ApiPropertyOptional({ enum: BIRTH_PRECISION, nullable: true })
  @whenPresent()
  @IsIn(BIRTH_PRECISION)
  birthPrecision?: BirthPrecision | null;

  @ApiProperty({ enum: SIZE })
  @IsIn(SIZE)
  size!: Size;

  @ApiProperty({ enum: COLORS, isArray: true, minItems: 1, maxItems: 4 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsIn(COLORS, { each: true })
  colors!: Color[];

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 500 })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(500)
  distinctiveMarks?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Boolean })
  @whenPresent()
  @IsBoolean()
  neutered?: boolean | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '620098100123456',
    description: '15 digits (ISO 11784); only ever returned to the owner',
  })
  @whenPresent()
  @trim()
  @IsString()
  @Matches(/^\d{15}$/, { message: 'microchip must be exactly 15 digits' })
  microchip?: string | null;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: ANIMAL_MAX_PHOTOS,
    description: 'READY photos owned by the caller; order = display order',
  })
  @whenDefined()
  @IsArray()
  @IsUUID(undefined, { each: true })
  photoIds?: string[];
}

/** Same rules as create, every field optional; `null` clears the nullable ones. */
export class UpdateAnimalDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 40 })
  @whenDefined()
  @trim()
  @IsString()
  @Length(1, 40)
  name?: string;

  @ApiPropertyOptional({ enum: SPECIES })
  @whenDefined()
  @IsIn(SPECIES)
  species?: Species;

  @ApiPropertyOptional({ nullable: true, type: Number })
  @whenPresent()
  @IsInt()
  @IsPositive()
  breedId?: number | null;

  @ApiPropertyOptional({ enum: SEX })
  @whenDefined()
  @IsIn(SEX)
  sex?: Sex;

  @ApiPropertyOptional({ nullable: true, type: String, example: '2021-05-01' })
  @whenPresent()
  @IsIsoDate()
  birthDate?: string | null;

  @ApiPropertyOptional({ enum: BIRTH_PRECISION, nullable: true })
  @whenPresent()
  @IsIn(BIRTH_PRECISION)
  birthPrecision?: BirthPrecision | null;

  @ApiPropertyOptional({ enum: SIZE })
  @whenDefined()
  @IsIn(SIZE)
  size?: Size;

  @ApiPropertyOptional({
    enum: COLORS,
    isArray: true,
    minItems: 1,
    maxItems: 4,
  })
  @whenDefined()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsIn(COLORS, { each: true })
  colors?: Color[];

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 500 })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(500)
  distinctiveMarks?: string | null;

  @ApiPropertyOptional({ nullable: true, type: Boolean })
  @whenPresent()
  @IsBoolean()
  neutered?: boolean | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @whenPresent()
  @trim()
  @IsString()
  @Matches(/^\d{15}$/, { message: 'microchip must be exactly 15 digits' })
  microchip?: string | null;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: ANIMAL_MAX_PHOTOS,
    description: 'When present, replaces the whole photo set and order',
  })
  @whenDefined()
  @IsArray()
  @IsUUID(undefined, { each: true })
  photoIds?: string[];
}

export class SetAnimalPhotosDto {
  @ApiProperty({ type: [String], format: 'uuid', maxItems: ANIMAL_MAX_PHOTOS })
  @IsArray()
  @IsUUID(undefined, { each: true })
  photoIds!: string[];
}

export class ListBreedsQueryDto {
  @ApiPropertyOptional({ enum: SPECIES })
  @IsOptional()
  @IsIn(SPECIES)
  species?: Species;
}
