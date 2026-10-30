import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import {
  UpcomingHealthPageDto,
  UpcomingHealthQueryDto,
} from './dto/health-booklet.dto.js';
import { HealthBookletService } from './health-booklet.service.js';

@ApiTags('health')
@ApiBearerAuth()
@Controller('me/health')
export class MyHealthController {
  constructor(private readonly health: HealthBookletService) {}

  @Get('upcoming')
  @ApiOkResponse({
    type: UpcomingHealthPageDto,
    description:
      'Pending entries of all my animals (or ?animalId=), soonest first: (nextDueAt ASC, id ASC)',
  })
  upcoming(
    @CurrentUser() user: AuthUser,
    @Query() query: UpcomingHealthQueryDto,
  ) {
    return this.health.upcoming(user.id, query);
  }
}
