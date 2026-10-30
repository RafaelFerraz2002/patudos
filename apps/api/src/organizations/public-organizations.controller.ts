import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/auth/index.js';
import { PublicOrganizationPageDto } from './dto/organization.dto.js';
import { OrganizationsService } from './organizations.service.js';

/** The web page `/o/[slug]` (the Next.js server calls it). Always anonymous. */
@ApiTags('public')
@Public()
@Controller('public/organizations')
export class PublicOrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOkResponse({
    type: PublicOrganizationPageDto,
    description:
      'A verified, active organization and its OPEN found reports; anything else 404 ORG_NOT_FOUND',
  })
  get(@Param('slug') slug: string): Promise<PublicOrganizationPageDto> {
    return this.organizations.publicPage(slug);
  }
}
