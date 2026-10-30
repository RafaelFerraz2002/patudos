import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ADMIN_ORGANIZATION_ACTIONS,
  type AdminOrganization,
  type AdminOrganizationAction,
  COLORS,
  type Color,
  CUSTODY,
  type Custody,
  isHttpUrl,
  isValidNif,
  type NearbyOrganization,
  ORG_ADDRESS_MAX,
  ORG_ADDRESS_MIN,
  ORG_DESCRIPTION_MAX,
  ORG_EMAIL_MAX,
  ORG_NAME_MAX,
  ORG_NAME_MIN,
  ORG_OPENING_HOURS_MAX,
  ORG_REASON_MAX,
  ORG_REASON_MIN,
  ORG_WEBSITE_MAX,
  ORGANIZATION_KINDS,
  ORGANIZATION_VERIFICATION_STATUS,
  type OrganizationKind,
  type OrganizationVerificationStatus,
  type OwnOrganization,
  type PublicOrganization,
  type PublicOrganizationPage,
  type PublicOrgFoundReport,
  SEX,
  type Sex,
  SIZE,
  type Size,
  SPECIES,
  type Species,
} from '@patudos/shared';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  Validate,
  ValidateIf,
  ValidateNested,
  type ValidatorConstraintInterface,
  ValidatorConstraint,
} from 'class-validator';
import {
  CursorPageDto,
  CursorQueryDto,
} from '../../common/pagination/cursor.js';
import { PHONE_PATTERN } from '../../common/phone.js';
import { PhotoDto } from '../../media/photo.mapper.js';
import {
  LatLngDto,
  NearbyFeedQueryDto,
  trim,
  whenDefined,
  whenPresent,
} from '../../posts/dto/post.dto.js';

@ValidatorConstraint({ name: 'isHttpUrl' })
class HttpUrlConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isHttpUrl(value);
  }
  defaultMessage(): string {
    return 'website must be an http(s) URL';
  }
}

@ValidatorConstraint({ name: 'isValidNif' })
class NifConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isValidNif(value);
  }
  defaultMessage(): string {
    return 'nif must be 9 digits with a valid check digit';
  }
}

// ---------- input ----------

/**
 * Mirrors `organizationInputSchema`. Optional fields accept null (to clear them on PATCH);
 * the phone is validated with its spaces and stored without them (normalizePhone).
 */
export class OrganizationInputDto {
  @ApiProperty({ enum: ORGANIZATION_KINDS })
  @IsIn(ORGANIZATION_KINDS)
  kind!: OrganizationKind;

  @ApiProperty({ minLength: ORG_NAME_MIN, maxLength: ORG_NAME_MAX })
  @trim()
  @IsString()
  @Length(ORG_NAME_MIN, ORG_NAME_MAX)
  name!: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_DESCRIPTION_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ORG_DESCRIPTION_MAX)
  description?: string | null;

  @ApiProperty({ minLength: ORG_ADDRESS_MIN, maxLength: ORG_ADDRESS_MAX })
  @trim()
  @IsString()
  @Length(ORG_ADDRESS_MIN, ORG_ADDRESS_MAX)
  addressText!: string;

  @ApiProperty({
    type: LatLngDto,
    description: 'Exact and public (a business address, decision O5)',
  })
  @IsObject()
  @ValidateNested()
  @Type(() => LatLngDto)
  location!: LatLngDto;

  @ApiProperty({ example: '+351 200 000 001', description: 'Public' })
  @trim()
  @IsString()
  @Matches(PHONE_PATTERN)
  phone!: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_WEBSITE_MAX,
    description: 'http(s) only',
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ORG_WEBSITE_MAX)
  @Validate(HttpUrlConstraint)
  website?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_EMAIL_MAX,
    description: 'Public; the account email is never shown',
  })
  @whenPresent()
  @trim()
  @IsEmail()
  @MaxLength(ORG_EMAIL_MAX)
  contactEmail?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_OPENING_HOURS_MAX,
    description: 'Free text, may span several lines',
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ORG_OPENING_HOURS_MAX)
  openingHours?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'One of your READY photos; null removes it',
  })
  @whenPresent()
  @IsUUID()
  logoPhotoId?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: '123456789',
    description:
      'Portuguese tax number (9 digits, valid check digit). Private: only you, admins and your data export',
  })
  @whenPresent()
  @trim()
  @IsString()
  @Validate(NifConstraint)
  nif?: string | null;
}

/**
 * `PATCH /me/organization`: any subset. The required fields reject null (`whenDefined`); the
 * optional ones accept it to clear the value.
 */
export class OrganizationPatchDto {
  @ApiPropertyOptional({ enum: ORGANIZATION_KINDS })
  @whenDefined()
  @IsIn(ORGANIZATION_KINDS)
  kind?: OrganizationKind;

  @ApiPropertyOptional({ minLength: ORG_NAME_MIN, maxLength: ORG_NAME_MAX })
  @whenDefined()
  @trim()
  @IsString()
  @Length(ORG_NAME_MIN, ORG_NAME_MAX)
  name?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_DESCRIPTION_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ORG_DESCRIPTION_MAX)
  description?: string | null;

  @ApiPropertyOptional({
    minLength: ORG_ADDRESS_MIN,
    maxLength: ORG_ADDRESS_MAX,
  })
  @whenDefined()
  @trim()
  @IsString()
  @Length(ORG_ADDRESS_MIN, ORG_ADDRESS_MAX)
  addressText?: string;

  @ApiPropertyOptional({ type: LatLngDto })
  @whenDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => LatLngDto)
  location?: LatLngDto;

  @ApiPropertyOptional({ example: '+351 200 000 001' })
  @whenDefined()
  @trim()
  @IsString()
  @Matches(PHONE_PATTERN)
  phone?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_WEBSITE_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ORG_WEBSITE_MAX)
  @Validate(HttpUrlConstraint)
  website?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_EMAIL_MAX,
  })
  @whenPresent()
  @trim()
  @IsEmail()
  @MaxLength(ORG_EMAIL_MAX)
  contactEmail?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    maxLength: ORG_OPENING_HOURS_MAX,
  })
  @whenPresent()
  @trim()
  @IsString()
  @MaxLength(ORG_OPENING_HOURS_MAX)
  openingHours?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  @whenPresent()
  @IsUUID()
  logoPhotoId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @whenPresent()
  @trim()
  @IsString()
  @Validate(NifConstraint)
  nif?: string | null;
}

export class NearbyOrganizationsQueryDto extends NearbyFeedQueryDto {
  @ApiPropertyOptional({ enum: ORGANIZATION_KINDS })
  @IsOptional()
  @IsIn(ORGANIZATION_KINDS)
  kind?: OrganizationKind;
}

export class AdminOrganizationsQueryDto extends CursorQueryDto {
  @ApiPropertyOptional({
    enum: ORGANIZATION_VERIFICATION_STATUS,
    default: 'PENDING',
  })
  @IsOptional()
  @IsIn(ORGANIZATION_VERIFICATION_STATUS)
  status: OrganizationVerificationStatus = 'PENDING';
}

export class AdminOrganizationActionDto {
  @ApiProperty({
    enum: ADMIN_ORGANIZATION_ACTIONS,
    description:
      'APPROVE a PENDING request; REJECT a PENDING one or revoke a VERIFIED one',
  })
  @IsIn(ADMIN_ORGANIZATION_ACTIONS)
  action!: AdminOrganizationAction;

  @ApiPropertyOptional({
    minLength: ORG_REASON_MIN,
    maxLength: ORG_REASON_MAX,
    description: 'Required to REJECT; sent to the requester',
  })
  @ValidateIf(
    (o: AdminOrganizationActionDto) =>
      o.action === 'REJECT' || o.reason !== undefined,
  )
  @trim()
  @IsString()
  @Length(ORG_REASON_MIN, ORG_REASON_MAX)
  reason?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'Required to APPROVE: the `updatedAt` the admin reviewed. 409 ORG_CHANGED when the owner edited the request since',
  })
  @ValidateIf(
    (o: AdminOrganizationActionDto) =>
      o.action === 'APPROVE' || o.expectedUpdatedAt !== undefined,
  )
  @IsISO8601({ strict: true })
  expectedUpdatedAt?: string;
}

// ---------- output ----------

export class PublicOrganizationDto implements PublicOrganization {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() publicSlug!: string;
  @ApiProperty({ enum: ORGANIZATION_KINDS }) kind!: OrganizationKind;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() addressText!: string;
  @ApiProperty({ type: LatLngDto, description: 'Exact (public on purpose)' })
  location!: LatLngDto;
  @ApiProperty() phone!: string;
  @ApiProperty({ nullable: true, type: String }) website!: string | null;
  @ApiProperty({ nullable: true, type: String }) contactEmail!: string | null;
  @ApiProperty({ nullable: true, type: String }) openingHours!: string | null;
  @ApiProperty({ type: PhotoDto, nullable: true }) logo!: PhotoDto | null;
  @ApiProperty() verifiedAt!: string;
}

export class NearbyOrganizationDto
  extends PublicOrganizationDto
  implements NearbyOrganization
{
  @ApiProperty({ description: 'km, one decimal' }) distanceKm!: number;
}

export class NearbyOrganizationPageDto extends CursorPageDto<NearbyOrganizationDto> {
  @ApiProperty({ type: [NearbyOrganizationDto] })
  declare items: NearbyOrganizationDto[];
}

/** The organization's own view; `verifiedAt` is null unless VERIFIED. */
export class OwnOrganizationDto implements OwnOrganization {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() publicSlug!: string;
  @ApiProperty({ enum: ORGANIZATION_KINDS }) kind!: OrganizationKind;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() addressText!: string;
  @ApiProperty({ type: LatLngDto }) location!: LatLngDto;
  @ApiProperty() phone!: string;
  @ApiProperty({ nullable: true, type: String }) website!: string | null;
  @ApiProperty({ nullable: true, type: String }) contactEmail!: string | null;
  @ApiProperty({ nullable: true, type: String }) openingHours!: string | null;
  @ApiProperty({ type: PhotoDto, nullable: true }) logo!: PhotoDto | null;
  @ApiProperty({ nullable: true, type: String }) verifiedAt!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Private' })
  nif!: string | null;
  @ApiProperty({ enum: ORGANIZATION_VERIFICATION_STATUS })
  verificationStatus!: OrganizationVerificationStatus;
  @ApiProperty({ nullable: true, type: String })
  rejectionReason!: string | null;
  @ApiProperty({ description: 'Last (re)submission for review' })
  submittedAt!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ description: 'Web page /o/<slug> (reachable while VERIFIED)' })
  shareUrl!: string;
}

export class OrganizationRequesterDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: 'Personal name of the account' })
  displayName!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) status!:
    'ACTIVE' | 'SUSPENDED';
  @ApiProperty() createdAt!: string;
}

export class AdminOrganizationDto
  extends OwnOrganizationDto
  implements AdminOrganization
{
  @ApiProperty({ type: OrganizationRequesterDto })
  requester!: OrganizationRequesterDto;
  @ApiProperty({
    description: 'Version of the row; APPROVE sends it as expectedUpdatedAt',
  })
  updatedAt!: string;
}

export class AdminOrganizationPageDto extends CursorPageDto<AdminOrganizationDto> {
  @ApiProperty({ type: [AdminOrganizationDto] })
  declare items: AdminOrganizationDto[];
}

export class PublicOrgFoundReportDto implements PublicOrgFoundReport {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: SPECIES }) species!: Species;
  @ApiProperty({ enum: SIZE }) size!: Size;
  @ApiProperty({ enum: COLORS, isArray: true }) colors!: Color[];
  @ApiProperty({ enum: SEX }) sex!: Sex;
  @ApiProperty({ enum: CUSTODY }) custody!: Custody;
  @ApiProperty({ nullable: true, type: String }) note!: string | null;
  @ApiProperty() foundAt!: string;
  @ApiProperty({ type: [PhotoDto] }) photos!: PhotoDto[];
}

export class PublicOrganizationPageDto implements PublicOrganizationPage {
  @ApiProperty({ type: PublicOrganizationDto })
  organization!: PublicOrganizationDto;
  @ApiProperty({
    type: [PublicOrgFoundReportDto],
    description:
      'Up to 20 OPEN found reports, newest first, without location (the animal is at the organization)',
  })
  foundReports!: PublicOrgFoundReportDto[];
}
