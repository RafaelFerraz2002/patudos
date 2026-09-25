import { ApiProperty } from '@nestjs/swagger';
import {
  type CreateUploadBody,
  type CreateUploadResponse,
  UPLOAD_CONTENT_TYPES,
  UPLOAD_MAX_BYTES,
} from '@patudos/shared';
import { IsIn, IsInt, Max, Min } from 'class-validator';

export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];

export class CreateUploadDto implements CreateUploadBody {
  @ApiProperty({ enum: UPLOAD_CONTENT_TYPES, example: 'image/jpeg' })
  @IsIn(UPLOAD_CONTENT_TYPES)
  contentType!: UploadContentType;

  @ApiProperty({
    description: `Size of the file in bytes (max ${UPLOAD_MAX_BYTES})`,
    minimum: 1,
    maximum: UPLOAD_MAX_BYTES,
    example: 245_000,
  })
  @IsInt()
  @Min(1)
  @Max(UPLOAD_MAX_BYTES)
  sizeBytes!: number;
}

export class CreateUploadResponseDto implements CreateUploadResponse {
  @ApiProperty({ format: 'uuid' }) photoId!: string;
  @ApiProperty({
    description: 'PUT the raw file here (within `expiresAt`) with `headers`',
  })
  uploadUrl!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { 'content-type': 'image/jpeg' },
  })
  headers!: Record<string, string>;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
}
