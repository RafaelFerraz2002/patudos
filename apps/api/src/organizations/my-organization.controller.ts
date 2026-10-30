import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { OrgThrottle } from '../common/throttle.js';
import {
  OrganizationInputDto,
  OrganizationPatchDto,
  OwnOrganizationDto,
} from './dto/organization.dto.js';
import { OrganizationsService } from './organizations.service.js';

/** The caller's own organization request. No id in the path: it is always the caller's. */
@ApiTags('organizations')
@ApiBearerAuth()
@Controller('me/organization')
export class MyOrganizationController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @ApiOkResponse({
    type: OwnOrganizationDto,
    description: '404 ORG_NOT_FOUND without a request',
  })
  get(@CurrentUser() user: AuthUser): Promise<OwnOrganizationDto> {
    return this.organizations.getMine(user.id);
  }

  @Post()
  @OrgThrottle()
  @ApiCreatedResponse({
    type: OwnOrganizationDto,
    description:
      'Request (PENDING); the account becomes ORGANIZATION. 409 ORG_ALREADY_EXISTS',
  })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: OrganizationInputDto,
  ): Promise<OwnOrganizationDto> {
    return this.organizations.create(user.id, dto);
  }

  @Patch()
  @OrgThrottle()
  @ApiOkResponse({
    type: OwnOrganizationDto,
    description:
      'Edit. REJECTED → PENDING (resubmit); VERIFIED → PENDING when name, kind or NIF change',
  })
  update(
    @CurrentUser() user: AuthUser,
    @Body() dto: OrganizationPatchDto,
  ): Promise<OwnOrganizationDto> {
    return this.organizations.update(user.id, dto);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description:
      'Withdraws the request / stops being an organization; the account is PERSONAL again',
  })
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    await this.organizations.remove(user.id);
  }
}
