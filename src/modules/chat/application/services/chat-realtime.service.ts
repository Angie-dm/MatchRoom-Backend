import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';

/**
 * Thin bridge between the chat service and the Socket.IO gateway.
 *
 * Keeping the server reference here avoids a circular dependency between the
 * service and the gateway that emits the events.
 */
@Injectable()
export class ChatRealtimeService {
  private readonly logger = new Logger(ChatRealtimeService.name);
  private server: Server | null = null;

  setServer(server: Server): void {
    this.server = server;
  }

  emitToConversation(
    conversationId: string,
    event: string,
    payload: unknown,
  ): void {
    this.server?.to(this.conversationRoom(conversationId)).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(this.userRoom(userId)).emit(event, payload);
  }

  conversationRoom(conversationId: string): string {
    return `conversation:${conversationId}`;
  }

  userRoom(userId: string): string {
    return `user:${userId}`;
  }

  logDisconnectedUser(userId: string): void {
    this.logger.debug(`Chat socket disconnected for user ${userId}`);
  }
}
