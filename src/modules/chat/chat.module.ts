import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MediaModule } from '../media/media.module.js';
import { ChatQueryService } from './application/services/chat-query.service.js';
import { ChatRealtimeService } from './application/services/chat-realtime.service.js';
import { ChatService } from './application/services/chat.service.js';
import { Conversation, ConversationParticipant, Message } from './domain/entities/index.js';
import { ChatController } from './presentation/controllers/chat.controller.js';
import { ChatGateway } from './presentation/gateways/chat.gateway.js';
import { ChatSessionGuard } from './presentation/guards/chat-session.guard.js';

/**
 * Chat bounded context: HTTP history/messages plus the `/chat` Socket.IO
 * namespace. The realtime service is shared so the gateway never depends on
 * the service that emits events.
 */
@Module({
  imports: [
    AccountsModule,
    NotificationsModule,
    MediaModule,
    TypeOrmModule.forFeature([Conversation, ConversationParticipant, Message]),
  ],
  controllers: [ChatController],
  providers: [
    ChatService,
    ChatQueryService,
    ChatRealtimeService,
    ChatGateway,
    ChatSessionGuard,
  ],
  exports: [ChatService],
})
export class ChatModule {}
