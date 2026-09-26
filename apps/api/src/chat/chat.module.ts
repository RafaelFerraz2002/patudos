import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { FoundModule } from '../found/found.module.js';
import { UsersModule } from '../users/users.module.js';
import { ChatController } from './chat.controller.js';
import { ConversationsService } from './conversations.service.js';
import { MessagesService } from './messages.service.js';

/** Conversations about an alert / found report: REST + polling + push (PLAN §1). */
@Module({
  imports: [UsersModule, AlertsModule, FoundModule],
  controllers: [ChatController],
  providers: [ConversationsService, MessagesService],
})
export class ChatModule {}
