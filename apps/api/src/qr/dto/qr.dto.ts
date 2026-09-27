import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  type PublicQrAnimal,
  type PublicQrPage,
  type QrInfo,
  QR_MESSAGE_MAX,
  type QrScan,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import { IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import { AlertDto } from '../../alerts/dto/alert.dto.js';
import { PublicAnimalDto } from '../../animals/dto/animal.dto.js';
import { CursorPageDto } from '../../common/pagination/cursor.js';
import { LatLngDto, trim, whenPresent } from '../../posts/dto/post.dto.js';
import { Honeypot, PHONE_PATTERN } from '../../public/dto/public.dto.js';
import { PublicUserDto } from '../../users/dto/user.dto.js';

// ---------- output ----------

/** Mirrors `publicQrAnimalSchema`: never microchip, qrToken, counters or contacts. */
export class PublicQrAnimalDto
  extends PickType(PublicAnimalDto, [
    'id',
    'name',
    'species',
    'breed',
    'sex',
    'size',
    'colors',
    'distinctiveMarks',
    'photos',
    'owner',
  ] as const)
  implements PublicQrAnimal {}

/** Mirrors `publicQrPageSchema`. The token is only ever in the URL. */
export class PublicQrPageDto implements PublicQrPage {
  @ApiProperty({ type: PublicQrAnimalDto }) animal!: PublicQrAnimalDto;
  @ApiProperty({
    type: AlertDto,
    nullable: true,
    description: "The animal's ACTIVE alert (public view), or null",
  })
  activeAlert!: AlertDto | null;
  @ApiProperty({ example: 'patudos://q/abcdefghijklmnopqrst' })
  appUrl!: string;
}

/** `POST /public/qr/:token/found` → 201. */
export class QrScanCreatedDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
}

/** Mirrors `qrScanSchema`. Owner-only: exact location and contact phone. */
export class QrScanDto implements QrScan {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) animalId!: string;
  @ApiProperty({
    type: PublicUserDto,
    nullable: true,
    description: 'null = anonymous (web) or a deleted account',
  })
  scanner!: PublicUserDto | null;
  @ApiProperty({ type: LatLngDto, nullable: true, description: 'Exact point' })
  location!: LatLngDto | null;
  @ApiProperty({ nullable: true, type: String }) message!: string | null;
  @ApiProperty({ nullable: true, type: String })
  contactPhone!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'HAVE_IT sighting created on the ACTIVE alert at scan time',
  })
  sightingId!: string | null;
  @ApiProperty() createdAt!: string;
}

export class QrScanPageDto extends CursorPageDto<QrScanDto> {
  @ApiProperty({ type: [QrScanDto] }) declare items: QrScanDto[];
}

/**
 * Mirrors `qrInfoSchema`. `pngUrl` / `pdfUrl` are API paths relative to the API base URL
 * (`/v1/animals/:id/qr.png`); clients prefix their API base URL and send the bearer token.
 */
export class QrInfoDto implements QrInfo {
  @ApiProperty() token!: string;
  @ApiProperty({
    example: 'https://patudos.pt/q/abcdefghijklmnopqrst',
    description: 'Public web URL encoded in the QR',
  })
  url!: string;
  @ApiProperty({ example: '/v1/animals/{id}/qr.png' }) pngUrl!: string;
  @ApiProperty({ example: '/v1/animals/{id}/qr.pdf' }) pdfUrl!: string;
  @ApiProperty() scansCount!: number;
  @ApiProperty({ nullable: true, type: String }) lastScanAt!: string | null;
}

// ---------- input ----------

/** Mirrors `publicQrFoundBodySchema`: "Encontrei este animal" from the QR page. */
export class PublicQrFoundDto {
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: QR_MESSAGE_MAX,
    description: 'Only the animal owner ever sees it',
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(QR_MESSAGE_MAX)
  message?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '+351 912 345 678',
    description: 'Only the animal owner ever sees it',
  })
  @whenPresent()
  @trim()
  @IsString()
  @Matches(PHONE_PATTERN, { message: '$property must be a phone number' })
  contactPhone?: string | null;

  @ApiPropertyOptional({
    type: LatLngDto,
    nullable: true,
    description: 'Where the animal is (exact; only the owner sees it)',
  })
  @whenPresent()
  @ValidateNested()
  @Type(() => LatLngDto)
  location?: LatLngDto | null;

  @Honeypot()
  website?: string;
}
