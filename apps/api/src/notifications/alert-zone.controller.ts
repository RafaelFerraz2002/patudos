import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { AlertZoneService } from './alert-zone.service.js';
import {
  AlertZoneResponseDto,
  PutAlertZoneDto,
} from './dto/notifications.dto.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me/alert-zone')
export class AlertZoneController {
  constructor(private readonly zones: AlertZoneService) {}

  @Get()
  @ApiOkResponse({ type: AlertZoneResponseDto })
  get(@CurrentUser() user: AuthUser) {
    return this.zones.get(user.id);
  }

  @Put()
  @ApiOkResponse({
    type: AlertZoneResponseDto,
    description: 'Returns the stored point (shifted ~200 m), not the one sent',
  })
  put(@CurrentUser() user: AuthUser, @Body() dto: PutAlertZoneDto) {
    return this.zones.put(user.id, dto);
  }
}
