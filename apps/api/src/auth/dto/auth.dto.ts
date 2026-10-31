import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  LEGAL_VERSIONS,
  type LegalVersion,
  LOCALES,
  type Locale,
} from '@patudos/shared';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PrivateUserDto } from '../../users/dto/user.dto.js';

const normalizeEmail = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

export class RegisterDto {
  @ApiProperty({ example: 'ana@example.com' })
  @normalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ example: 'Ana Silva' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 60)
  displayName!: string;

  @ApiPropertyOptional({ enum: LOCALES })
  @IsOptional()
  @IsIn(LOCALES)
  locale?: Locale;

  @ApiProperty({
    enum: LEGAL_VERSIONS,
    description:
      'Version (YYYY-MM-DD) of the terms and privacy policy the app showed; recorded with the acceptance time',
  })
  @IsIn(LEGAL_VERSIONS)
  termsVersion!: LegalVersion;
}

export class LoginDto {
  @ApiProperty()
  @normalizeEmail()
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  password!: string;
}

export class RefreshDto {
  @ApiProperty()
  @IsString()
  @MinLength(20)
  refreshToken!: string;
}

export class LogoutDto extends RefreshDto {
  @ApiPropertyOptional({
    description:
      "This device's Expo push token: removed from the refresh token's user so a signed-out phone stops getting pushes",
  })
  @IsOptional()
  @IsString()
  @Length(10, 200)
  expoPushToken?: string;
}

export class ForgotPasswordDto {
  @ApiProperty()
  @normalizeEmail()
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @normalizeEmail()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}

export class GoogleSignInDto {
  @ApiProperty({
    minLength: 20,
    maxLength: 4096,
    description:
      'Google ID token from the app (requested with the WEB client ID); verified locally, never stored',
  })
  @IsString()
  @Length(20, 4096)
  idToken!: string;

  @ApiPropertyOptional({
    enum: LEGAL_VERSIONS,
    description:
      'Terms/privacy version the app showed. Required only to create an account (422 TERMS_REQUIRED without it); ignored for an existing one',
  })
  @IsOptional()
  @IsIn(LEGAL_VERSIONS)
  termsVersion?: LegalVersion;

  @ApiPropertyOptional({
    enum: LOCALES,
    description: 'Locale of a new account (default pt-PT)',
  })
  @IsOptional()
  @IsIn(LOCALES)
  locale?: Locale;

  @ApiPropertyOptional({
    minLength: 2,
    maxLength: 60,
    description:
      'Display name of a new account (typed on the register form); default: the Google name. Ignored for an existing account',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 60)
  displayName?: string;
}

export class AuthProvidersDto {
  @ApiProperty({
    description:
      'Whether this server accepts POST /auth/google (GOOGLE_OAUTH_CLIENT_IDS set)',
  })
  google!: boolean;
}

export class AuthTokensDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty({ description: 'Seconds until the access token expires' })
  accessExpiresIn!: number;
  @ApiProperty() refreshToken!: string;
}

export class AuthResponseDto {
  @ApiProperty({ type: PrivateUserDto }) user!: PrivateUserDto;
  @ApiProperty({ type: AuthTokensDto }) tokens!: AuthTokensDto;
}
