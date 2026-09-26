import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { AlertsService } from './alerts.service.js';
import { AlertPageDto, MyAlertsQueryDto } from './dto/alert.dto.js';

@ApiTags('alerts')
@ApiBearerAuth()
@Controller('me/alerts')
export class MyAlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  @ApiOkResponse({
    type: AlertPageDto,
    description: 'Your alerts (every status unless filtered), newest first',
  })
  list(@CurrentUser() user: AuthUser, @Query() query: MyAlertsQueryDto) {
    return this.alerts.listMine(user.id, query);
  }
}
