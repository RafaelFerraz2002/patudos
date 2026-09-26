import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { CursorQueryDto } from '../common/pagination/cursor.js';
import { MessagesThrottle } from '../common/throttle.js';
import { ConversationsService } from './conversations.service.js';
import {
  ConversationDto,
  ConversationPageDto,
  CreateConversationDto,
  MessageDto,
  MessagePageDto,
  SendMessageDto,
  UpdateSharingDto,
} from './dto/chat.dto.js';
import { MessagesService } from './messages.service.js';

@ApiTags('chat')
@ApiBearerAuth()
@Controller('conversations')
export class ChatController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
  ) {}

  @Post()
  @ApiCreatedResponse({
    type: ConversationDto,
    description:
      'Started by the party who is not the owner of the alert / found report',
  })
  @ApiOkResponse({
    type: ConversationDto,
    description: 'Existing conversation for this context',
  })
  async start(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateConversationDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ConversationDto> {
    const { conversation, created } = await this.conversations.start(
      user.id,
      dto,
    );
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return conversation;
  }

  @Get()
  @ApiOkResponse({
    type: ConversationPageDto,
    description: 'Mine (either side), latest activity first',
  })
  list(@CurrentUser() user: AuthUser, @Query() query: CursorQueryDto) {
    return this.conversations.list(user.id, query);
  }

  @Get(':id')
  @ApiOkResponse({ type: ConversationDto })
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.conversations.get(user.id, id);
  }

  @Get(':id/messages')
  @ApiOkResponse({
    type: MessagePageDto,
    description: "Newest first; marks the counterpart's messages as read",
  })
  listMessages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: CursorQueryDto,
  ) {
    return this.messages.list(user.id, id, query);
  }

  @Post(':id/messages')
  @MessagesThrottle()
  @ApiCreatedResponse({ type: MessageDto })
  send(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messages.send(user.id, id, dto.body);
  }

  @Patch(':id/sharing')
  @ApiOkResponse({
    type: ConversationDto,
    description: 'Sets your own phone/email sharing for this conversation',
  })
  updateSharing(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateSharingDto,
  ) {
    return this.conversations.updateSharing(user.id, id, dto);
  }
}
