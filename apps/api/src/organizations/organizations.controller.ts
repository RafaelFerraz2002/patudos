import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, OptionalUser, Public } from '../common/auth/index.js';
import { CursorQueryDto } from '../common/pagination/cursor.js';
import { FoundReportPageDto } from '../found/dto/found.dto.js';
import {
  NearbyOrganizationPageDto,
  NearbyOrganizationsQueryDto,
  PublicOrganizationDto,
} from './dto/organization.dto.js';
import { OrganizationsService } from './organizations.service.js';

/**
 * Verified organizations in the app. Anonymous allowed; with a session, organizations
 * blocked either way are 404 and left out of `nearby` (decision 74).
 */
@ApiTags('organizations')
@Public()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  // Declared before ':slug' so "nearby" is never read as a slug.
  @Get('nearby')
  @ApiOkResponse({
    type: NearbyOrganizationPageDto,
    description: 'Verified organizations within radiusKm, nearest first',
  })
  nearby(
    @OptionalUser() viewer: AuthUser | null,
    @Query() query: NearbyOrganizationsQueryDto,
  ): Promise<NearbyOrganizationPageDto> {
    return this.organizations.nearby(query, viewer?.id ?? null);
  }

  @Get(':slug')
  @ApiOkResponse({
    type: PublicOrganizationDto,
    description: '404 ORG_NOT_FOUND unless verified, active and not blocked',
  })
  get(
    @OptionalUser() viewer: AuthUser | null,
    @Param('slug') slug: string,
  ): Promise<PublicOrganizationDto> {
    return this.organizations.getPublic(slug, viewer?.id ?? null);
  }

  @Get(':slug/found-reports')
  @ApiOkResponse({
    type: FoundReportPageDto,
    description: "The organization's OPEN found reports, newest first",
  })
  foundReports(
    @OptionalUser() viewer: AuthUser | null,
    @Param('slug') slug: string,
    @Query() query: CursorQueryDto,
  ): Promise<FoundReportPageDto> {
    return this.organizations.foundReports(slug, viewer?.id ?? null, query);
  }
}
