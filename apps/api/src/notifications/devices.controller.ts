import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { DevicesThrottle } from '../common/throttle.js';
import { RegisterDeviceDto } from './dto/notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me/devices')
export class DevicesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post()
  @DevicesThrottle()
  @ApiCreatedResponse({
    description:
      'Device registered; a token already registered by another user moves to the caller',
  })
  async register(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterDeviceDto,
  ) {
    await this.notifications.registerDevice(user.id, dto);
  }

  @Delete(':token')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description:
      "Removes the caller's device with this token (no-op otherwise)",
  })
  async remove(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    await this.notifications.removeDevice(user.id, token);
  }
}
