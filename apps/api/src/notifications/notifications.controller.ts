import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { CursorQueryDto } from '../common/pagination/cursor.js';
import {
  MarkNotificationsReadDto,
  NotificationPageDto,
  UnreadCountDto,
} from './dto/notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('unread-count')
  @ApiOkResponse({ type: UnreadCountDto })
  unreadCount(@CurrentUser() user: AuthUser) {
    return this.notifications.unreadCount(user.id);
  }

  @Get()
  @ApiOkResponse({ type: NotificationPageDto, description: 'Newest first' })
  list(@CurrentUser() user: AuthUser, @Query() query: CursorQueryDto) {
    return this.notifications.list(user.id, query);
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: UnreadCountDto,
    description: 'Marks `ids` read, or every notification when omitted',
  })
  markRead(
    @CurrentUser() user: AuthUser,
    @Body() dto: MarkNotificationsReadDto,
  ) {
    return this.notifications.markRead(user.id, dto.ids);
  }
}
