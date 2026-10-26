import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type AnimalSummary,
  COMMENT_MAX,
  type Comment,
  NEARBY_RADIUS_KM,
  POST_CAPTION_MAX,
  POST_MAX_ANIMALS,
  POST_MAX_PHOTOS,
  POST_TYPE,
  POST_VISIBILITY,
  type Post,
  SPECIES,
  type Species,
} from '@patudos/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  CursorPageDto,
  CursorQueryDto,
} from '../../common/pagination/cursor.js';
import { PhotoDto, PhotoVariantDto } from '../../media/photo.mapper.js';
import { PublicUserDto } from '../../users/dto/user.dto.js';

export type PostVisibility = (typeof POST_VISIBILITY)[number];
export type PostType = (typeof POST_TYPE)[number];

// ---------- output ----------

export class AnimalSummaryDto implements AnimalSummary {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SPECIES }) species!: Species;
  @ApiProperty() publicSlug!: string;
  @ApiProperty({ type: PhotoVariantDto, nullable: true })
  thumb!: PhotoVariantDto | null;
}

export class PostDto implements Post {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: POST_TYPE }) type!: PostType;
  @ApiProperty() caption!: string;
  @ApiProperty({ enum: POST_VISIBILITY }) visibility!: PostVisibility;
  @ApiProperty({ type: PublicUserDto }) author!: PublicUserDto;
  @ApiProperty({ type: [AnimalSummaryDto] }) animals!: AnimalSummaryDto[];
  @ApiProperty({ type: [PhotoDto] }) photos!: PhotoDto[];
  @ApiProperty() likesCount!: number;
  @ApiProperty() commentsCount!: number;
  @ApiProperty({ description: 'False for anonymous callers' })
  likedByMe!: boolean;
  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Only on the nearby feed; whole km, at least 1',
  })
  distanceKm?: number | null;
  @ApiProperty() createdAt!: string;
}

export class CommentDto implements Comment {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) postId!: string;
  @ApiProperty({ type: PublicUserDto }) author!: PublicUserDto;
  @ApiProperty() body!: string;
  @ApiProperty() createdAt!: string;
}

// ---------- input ----------

export const trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** Runs the validators only when a value was sent (undefined and null both skip). */
export const whenPresent = () =>
  ValidateIf((_, v: unknown) => v !== undefined && v !== null);
/** Runs the validators unless the key is absent; null is validated (and rejected). */
export const whenDefined = () => ValidateIf((_, v: unknown) => v !== undefined);

export class PostPageDto extends CursorPageDto<PostDto> {
  @ApiProperty({ type: [PostDto] }) declare items: PostDto[];
}

export class CommentPageDto extends CursorPageDto<CommentDto> {
  @ApiProperty({ type: [CommentDto] }) declare items: CommentDto[];
}

export class LatLngDto {
  @ApiProperty({ example: 41.1579, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @ApiProperty({ example: -8.6291, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;
}

export class CreatePostDto {
  @ApiPropertyOptional({ maxLength: POST_CAPTION_MAX, default: '' })
  @whenDefined()
  @trim()
  @IsString()
  @MaxLength(POST_CAPTION_MAX)
  caption: string = '';

  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: POST_MAX_ANIMALS,
    description: 'Animals owned by the caller that appear in the post',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(POST_MAX_ANIMALS)
  @IsUUID(undefined, { each: true })
  animalIds!: string[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: POST_MAX_PHOTOS,
    description: 'READY photos owned by the caller; order = display order',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(POST_MAX_PHOTOS)
  @IsUUID(undefined, { each: true })
  photoIds!: string[];

  @ApiPropertyOptional({ enum: POST_VISIBILITY, default: 'PUBLIC' })
  @whenDefined()
  @IsIn(POST_VISIBILITY)
  visibility: PostVisibility = 'PUBLIC';

  @ApiPropertyOptional({
    type: LatLngDto,
    nullable: true,
    description:
      'Where the post was made; stored only after a random 100–300 m offset',
  })
  @whenPresent()
  @ValidateNested()
  @Type(() => LatLngDto)
  location?: LatLngDto | null;
}

export class UpdatePostDto {
  @ApiPropertyOptional({ maxLength: POST_CAPTION_MAX })
  @whenDefined()
  @trim()
  @IsString()
  @MaxLength(POST_CAPTION_MAX)
  caption?: string;

  @ApiPropertyOptional({ enum: POST_VISIBILITY })
  @whenDefined()
  @IsIn(POST_VISIBILITY)
  visibility?: PostVisibility;
}

export class CreateCommentDto {
  @ApiProperty({ minLength: 1, maxLength: COMMENT_MAX })
  @trim()
  @IsString()
  @Length(1, COMMENT_MAX)
  body!: string;
}

/** Mirrors `nearbyFeedQuerySchema`: cursor + limit + a point + radius in km. */
export class NearbyFeedQueryDto extends CursorQueryDto {
  @ApiProperty({ example: 41.1579, minimum: -90, maximum: 90 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @ApiProperty({ example: -8.6291, minimum: -180, maximum: 180 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @ApiPropertyOptional({
    type: 'integer',
    description:
      'Whole km only (a decimal radius would make the radius filter a distance oracle)',
    default: NEARBY_RADIUS_KM.default,
    minimum: NEARBY_RADIUS_KM.min,
    maximum: NEARBY_RADIUS_KM.max,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(NEARBY_RADIUS_KM.min)
  @Max(NEARBY_RADIUS_KM.max)
  radiusKm: number = NEARBY_RADIUS_KM.default;
}
