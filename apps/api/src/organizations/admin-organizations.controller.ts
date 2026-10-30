import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser, Roles } from '../common/auth/index.js';
import {
  AdminOrganizationActionDto,
  AdminOrganizationDto,
  AdminOrganizationPageDto,
  AdminOrganizationsQueryDto,
} from './dto/organization.dto.js';
import { OrganizationReviewService } from './organization-review.service.js';

/** Organization review queue. Every route needs role ADMIN (403 FORBIDDEN otherwise). */
@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/organizations')
export class AdminOrganizationsController {
  constructor(private readonly reviews: OrganizationReviewService) {}

  @Get()
  @ApiOkResponse({
    type: AdminOrganizationPageDto,
    description:
      'Organizations with the given status (default PENDING), newest first',
  })
  list(
    @Query() query: AdminOrganizationsQueryDto,
  ): Promise<AdminOrganizationPageDto> {
    return this.reviews.list(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: AdminOrganizationDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminOrganizationDto> {
    return this.reviews.get(id);
  }

  @Patch(':id')
  @ApiOkResponse({
    type: AdminOrganizationDto,
    description:
      'APPROVE or REJECT (reason required; also revokes a VERIFIED one). 403 on your own organization, 409 ORG_INVALID_TRANSITION',
  })
  review(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminOrganizationActionDto,
  ): Promise<AdminOrganizationDto> {
    return this.reviews.review(admin.id, id, dto);
  }
}
