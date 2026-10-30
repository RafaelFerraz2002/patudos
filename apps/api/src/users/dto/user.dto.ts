import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ACCOUNT_TYPES,
  type AccountType,
  AUTH_METHODS,
  type AuthMethod,
  LOCALES,
  type Locale,
  ORGANIZATION_KINDS,
  type OrganizationKind,
  type OrgRef,
  type PrivateUser,
  type PublicUser,
} from '@patudos/shared';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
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

/** Badge reference of a public (verified, active) organization. */
export class OrgRefDto implements OrgRef {
  @ApiProperty() publicSlug!: string;
  @ApiProperty({ enum: ORGANIZATION_KINDS }) kind!: OrganizationKind;
  @ApiProperty() name!: string;
}

export class PublicUserDto implements PublicUser {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    description: 'The organization name for a public organization',
  })
  displayName!: string;
  @ApiProperty({
    type: PhotoDto,
    nullable: true,
    description: "A public organization's logo when it has one",
  })
  avatar!: PhotoDto | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty({
    type: OrgRefDto,
    nullable: true,
    description:
      'Only for a verified, active organization (the "Verificado" badge); null otherwise',
  })
  org!: OrgRefDto | null;
}

/** `displayName` and `avatar` are always the personal ones here. */
export class PrivateUserDto extends PublicUserDto implements PrivateUser {
  @ApiProperty() email!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({ enum: LOCALES }) locale!: Locale;
  @ApiProperty({ enum: ['USER', 'ADMIN'] }) role!: 'USER' | 'ADMIN';
  @ApiProperty({
    enum: ACCOUNT_TYPES,
    description:
      'ORGANIZATION while the account has an organization request (any status)',
  })
  accountType!: AccountType;
  @ApiProperty({
    description: 'Health booklet reminders (push + inbox); on by default',
  })
  healthReminders!: boolean;
  @ApiProperty({
    enum: AUTH_METHODS,
    isArray: true,
    description:
      'How the account signs in: PASSWORD when it has one (Google-only accounts have none), GOOGLE when a Google account is linked',
  })
  authMethods!: AuthMethod[];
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
  // Absent = unchanged; null is rejected (422), never handed to the non-nullable column (500).
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(LOCALES)
  locale?: Locale;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsUUID()
  avatarPhotoId?: string | null;

  @ApiPropertyOptional({
    description:
      "Health booklet reminders. Off = no inbox row and no push; turned back on, only today's and yesterday's milestones are still sent",
  })
  // Absent = unchanged; null is rejected like any non-boolean (422, not a 500 from Prisma).
  @ValidateIf((_, v) => v !== undefined)
  // The raw JSON value: implicit conversion would turn any string (even 'false') into true.
  @Transform(({ obj, key }) => (obj as Record<string, unknown>)[key])
  @IsBoolean()
  healthReminders?: boolean;
}

/**
 * Exactly one of the two (decision 243; none or both → 422 VALIDATION_ERROR, checked in
 * AuthService.confirmIdentity): the password, or a Google ID token of the linked Google account.
 */
export class DeleteMeDto {
  @ApiPropertyOptional({
    description: 'The account password (accounts with one)',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(1)
  password?: string;

  @ApiPropertyOptional({
    minLength: 20,
    maxLength: 4096,
    description:
      'A fresh Google ID token of the linked Google account (404 GOOGLE_SIGN_IN_DISABLED when Google is off)',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Length(20, 4096)
  googleIdToken?: string;
}
