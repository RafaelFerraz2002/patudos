import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  LOCALES,
  type Locale,
  type PrivateUser,
  type PublicUser,
} from '@patudos/shared';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { CursorPageDto } from '../../common/pagination/cursor.js';
import { PhotoDto } from '../../media/photo.mapper.js';

export class PublicUserDto implements PublicUser {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ type: PhotoDto, nullable: true }) avatar!: PhotoDto | null;
  @ApiProperty() createdAt!: string;
}

export class PrivateUserDto extends PublicUserDto implements PrivateUser {
  @ApiProperty() email!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ enum: LOCALES }) locale!: Locale;
  @ApiProperty({ enum: ['USER', 'ADMIN'] }) role!: 'USER' | 'ADMIN';
}

const trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class PublicUserPageDto extends CursorPageDto<PublicUserDto> {
  @ApiProperty({ type: [PublicUserDto] }) declare items: PublicUserDto[];
}

export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Ana Silva' })
  @IsOptional()
  @trim()
  @IsString()
  @Length(2, 60)
  displayName?: string;

  @ApiPropertyOptional({ nullable: true, example: '+351 912 345 678' })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.replace(/\s+/g, '') : value,
  )
  @IsString()
  @Matches(/^\+?[0-9]{9,20}$/)
  phone?: string | null;

  @ApiPropertyOptional({ enum: LOCALES })
  @IsOptional()
  @IsIn(LOCALES)
  locale?: Locale;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsUUID()
  avatarPhotoId?: string | null;
}

export class DeleteMeDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  password!: string;
}
