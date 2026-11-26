import { UseGuards } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WsException,
} from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import { env } from '../../../../config/env.js';
import {
  ConversationJoinDto,
  MessageReadEventDto,
} from '../../application/dto/chat.dto.js';
import { ChatRealtimeService } from '../../application/services/chat-realtime.service.js';
import { ChatService } from '../../application/services/chat.service.js';
import { ChatSessionGuard } from '../guards/chat-session.guard.js';

const corsOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

@WebSocketGateway({
  namespace: '/chat',
  cors: { origin: corsOrigins, credentials: true },
})
@UseGuards(ChatSessionGuard)
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  constructor(
    private readonly chatService: ChatService,
    private readonly realtime: ChatRealtimeService,
  ) {}

  afterInit(server: Server): void {
    this.realtime.setServer(server);
  }

  async handleConnection(client: Socket): Promise<void> {
    const userId = this.userId(client);
    await client.join(this.realtime.userRoom(userId));
  }

  handleDisconnect(client: Socket): void {
    const userId = client.data.userId as string | undefined;
    if (userId) {
      this.realtime.logDisconnectedUser(userId);
    }
  }

  @SubscribeMessage('conversation:join')
  async joinConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ConversationJoinDto,
  ): Promise<{ joined: true }> {
    if (!payload || !isUUID(payload.conversationId)) {
      throw new WsException('Invalid conversationId');
    }

    await this.chatService.assertParticipant(
      this.userId(client),
      payload.conversationId,
    );
    await client.join(this.realtime.conversationRoom(payload.conversationId));

    return { joined: true };
  }

  @SubscribeMessage('message:read')
  async markRead(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: MessageReadEventDto,
  ): Promise<{ readAt: string }> {
    if (!payload || !isUUID(payload.conversationId)) {
      throw new WsException('Invalid conversationId');
    }

    return this.chatService.markRead(
      this.userId(client),
      payload.conversationId,
    );
  }

  private userId(client: Socket): string {
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      throw new WsException('Authentication is required');
    }
    return userId;
  }
}
