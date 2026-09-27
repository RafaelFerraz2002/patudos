import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  type PublicAlert,
  type PublicSightingCreated,
  SIGHTING_NOTE_MAX,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { AlertDto } from '../../alerts/dto/alert.dto.js';
import {
  CreateSightingDto,
  SightingDto,
} from '../../alerts/dto/sighting.dto.js';
import { LatLngDto, trim, whenPresent } from '../../posts/dto/post.dto.js';

/** `phoneSchema`'s pattern (validated with the spaces; `normalizePhone` strips them). */
export const PHONE_PATTERN = /^\+?[0-9 ]{9,20}$/;

/**
 * Stored form of a validated phone, like `phoneSchema`'s transform. Not a class-transformer
 * Transform: that would run before validation and change what the pattern counts.
 */
export function normalizePhone(phone: string): string {
  return phone.replace(/\s+/g, '');
}

/** Longest honeypot value accepted (same as the zod schemas). */
const HONEYPOT_MAX = 200;

/** The honeypot field: hidden from humans by the web form; bots fill it. */
export const Honeypot = () =>
  applyDecorators(
    ApiPropertyOptional({
      description:
        'Honeypot: leave empty. When filled the request is ignored (204)',
      maxLength: HONEYPOT_MAX,
    }),
    IsOptional(),
    IsString(),
    MaxLength(HONEYPOT_MAX),
  );

// ---------- output ----------

/** Mirrors `publicAlertSchema`. */
export class PublicAlertDto extends AlertDto implements PublicAlert {
  @ApiProperty({
    type: [SightingDto],
    description:
      'The 20 newest sightings, approximate points, no contact phones',
  })
  sightings!: SightingDto[];
}

/** Mirrors `publicSightingCreatedSchema`. */
export class PublicSightingCreatedDto implements PublicSightingCreated {
  @ApiProperty({ format: 'uuid' }) id!: string;
}

// ---------- input ----------

/** Mirrors `publicSightingBodySchema`: an anonymous "Vi este animal" (no photo). */
export class PublicSightingDto extends OmitType(CreateSightingDto, [
  'photoId',
] as const) {
  @Honeypot()
  website?: string;
}

/** Mirrors `publicHaveItBodySchema`: an anonymous "Encontrei este animal". */
export class PublicHaveItDto {
  @ApiProperty({ minLength: 3, maxLength: SIGHTING_NOTE_MAX })
  @trim()
  @IsString()
  @Length(3, SIGHTING_NOTE_MAX)
  note!: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '+351 912 345 678',
    description: 'Only the alert owner ever sees it',
  })
  @whenPresent()
  @trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: '$property must be a phone number' })
  contactPhone?: string | null;

  @ApiPropertyOptional({
    type: LatLngDto,
    nullable: true,
    description: "Where the animal is; default: the alert's last-seen point",
  })
  @whenPresent()
  @ValidateNested()
  @Type(() => LatLngDto)
  location?: LatLngDto | null;

  @Honeypot()
  website?: string;
}
