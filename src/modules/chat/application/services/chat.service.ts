import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { uuidv7 } from '../../../../common/utils/uuid.js';
import { MediaAsset } from '../../../media/domain/entities/index.js';
import { Notification } from '../../../notifications/domain/entities/index.js';
import { NotificationsService } from '../../../notifications/application/services/notifications.service.js';
import {
  Conversation,
  ConversationParticipant,
  type ConversationClosedReason,
} from '../../domain/entities/index.js';
import type {
  ChatMessageDto,
  ConversationDetailDto,
  ConversationListResponseDto,
  ListConversationsQueryDto,
  ListMessagesQueryDto,
  MessageListResponseDto,
  SendMessageDto,
} from '../dto/chat.dto.js';
import { ChatQueryService } from './chat-query.service.js';
import { ChatRealtimeService } from './chat-realtime.service.js';

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_message_id: string;
  body: string | null;
  media_asset_id: string | null;
  delivered_at: Date | null;
  read_at: Date | null;
  created_at: Date;
}

@Injectable()
export class ChatService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly query: ChatQueryService,
    private readonly realtime: ChatRealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  listConversations(
    userId: string,
    query: ListConversationsQueryDto,
  ): Promise<ConversationListResponseDto> {
    return this.query.listConversations(userId, query);
  }

  getConversation(
    userId: string,
    conversationId: string,
  ): Promise<ConversationDetailDto> {
    return this.query.getConversation(userId, conversationId);
  }

  listMessages(
    userId: string,
    conversationId: string,
    query: ListMessagesQueryDto,
  ): Promise<MessageListResponseDto> {
    return this.query.listMessages(userId, conversationId, query);
  }

  async startRentalConversation(
    propertyId: string,
    userId: string,
  ): Promise<ConversationDetailDto> {
    await this.assertVerifiedIdentity(userId);

    const property = await this.query.getRentalProperty(propertyId);

    if (!property || property.deletedAt !== null || property.status !== 'active') {
      throw new NotFoundException('Property not found');
    }

    if (property.landlordId === userId) {
      throw new BadRequestException(
        'You cannot start a conversation with your own property',
      );
    }

    if (await this.query.isBlocked(userId, property.landlordId)) {
      throw new ForbiddenException(
        'A block prevents contact with this property owner',
      );
    }

    const existing = await this.query.findConversationByRental(
      propertyId,
      userId,
    );
    if (existing) {
      return this.query.getConversation(userId, existing.id);
    }

    try {
      const conversation = await this.dataSource.transaction(
        async (manager) => {
          const conversations = manager.getRepository(Conversation);
          const created = await conversations.save(
            conversations.create({
              kind: 'rental',
              propertyId,
              initiatorUserId: userId,
              status: 'active',
            }),
          );

          await manager.getRepository(ConversationParticipant).insert([
            { conversationId: created.id, userId },
            { conversationId: created.id, userId: property.landlordId },
          ]);

          return created;
        },
      );

      return this.query.getConversation(userId, conversation.id);
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        const conversation = await this.query.findConversationByRental(
          propertyId,
          userId,
        );
        if (conversation) {
          return this.query.getConversation(userId, conversation.id);
        }
      }
      throw error;
    }
  }

  async createRoommateConversation(
    matchId: string,
    userAId: string,
    userBId: string,
    manager?: EntityManager,
  ): Promise<Conversation> {
    const run = async (entityManager: EntityManager): Promise<Conversation> => {
      const existing = await entityManager
        .getRepository(Conversation)
        .findOneBy({ matchId });

      if (existing) {
        return existing;
      }

      const conversations = entityManager.getRepository(Conversation);
      const created = await conversations.save(
        conversations.create({
          kind: 'roommate',
          matchId,
          status: 'active',
        }),
      );

      await entityManager.getRepository(ConversationParticipant).insert([
        { conversationId: created.id, userId: userAId },
        { conversationId: created.id, userId: userBId },
      ]);

      return created;
    };

    if (manager) {
      return run(manager);
    }

    try {
      return await this.dataSource.transaction(run);
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        const existing = await this.query.findConversationByMatch(matchId);
        if (existing) {
          return existing;
        }
      }
      throw error;
    }
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    input: SendMessageDto,
  ): Promise<ChatMessageDto> {
    await this.assertVerifiedIdentity(userId);

    const conversation = await this.query.assertParticipant(
      userId,
      conversationId,
    );

    if (conversation.status !== 'active') {
      throw new BadRequestException(
        'This conversation is closed and cannot receive messages',
      );
    }

    if (conversation.kind === 'roommate' && conversation.matchId) {
      await this.assertMatchIsActive(conversation.matchId);
    }

    const body = input.body?.trim() ?? null;
    if (!body && !input.mediaAssetId) {
      throw new BadRequestException(
        'A message must include text or an approved image',
      );
    }

    if (input.mediaAssetId) {
      await this.assertChatImage(input.mediaAssetId, userId);
    }

    const participants = await this.query.getParticipants(conversationId);
    const other = participants.find(
      (participant) => participant.userId !== userId,
    );

    if (other && (await this.query.isBlocked(userId, other.userId))) {
      throw new ForbiddenException(
        'A block prevents messages in this conversation',
      );
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const inserted = await manager.query<MessageRow[]>(
        `
          INSERT INTO messages (
            id, conversation_id, sender_id, client_message_id, body,
            media_asset_id
          )
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (conversation_id, sender_id, client_message_id)
          DO NOTHING
          RETURNING
            id::text AS id,
            conversation_id::text AS conversation_id,
            sender_id::text AS sender_id,
            client_message_id::text AS client_message_id,
            body,
            media_asset_id::text AS media_asset_id,
            delivered_at,
            read_at,
            created_at
        `,
        [
          uuidv7(),
          conversationId,
          userId,
          input.clientMessageId,
          body,
          input.mediaAssetId ?? null,
        ],
      );

      if (inserted.length > 0) {
        const message = inserted[0];
        await manager.query(
          'UPDATE conversations SET last_message_at = $2 WHERE id = $1',
          [conversationId, message.created_at],
        );
        const pushRecipientId = other && (await this.isInAppNotificationEnabled(manager, other.userId, 'new_message')) ? other.userId : null;
        if (pushRecipientId) {
          await manager.getRepository(Notification).insert({
            userId: pushRecipientId,
            kind: 'new_message',
            data: { conversationId },
          });
        }
        return { message, created: true, pushRecipientId };
      }

      const existing = await manager.query<MessageRow[]>(
        `
          SELECT
            id::text AS id,
            conversation_id::text AS conversation_id,
            sender_id::text AS sender_id,
            client_message_id::text AS client_message_id,
            body,
            media_asset_id::text AS media_asset_id,
            delivered_at,
            read_at,
            created_at
          FROM messages
          WHERE conversation_id = $1
            AND sender_id = $2
            AND client_message_id = $3
        `,
        [conversationId, userId, input.clientMessageId],
      );

      if (existing.length === 0) {
        throw new Error('Idempotent message could not be resolved');
      }

      return { message: existing[0], created: false, pushRecipientId: null };
    });

    const dto = this.toMessageDto(result.message);

    if (result.created) {
      // User rooms survive reconnects and deliver one event per connected
      // client. Broadcasting this event to both the conversation and user
      // rooms made a recipient that had joined the conversation receive it
      // twice.
      this.realtime.emitToUser(userId, 'message:new', dto);
      if (other) {
        this.realtime.emitToUser(other.userId, 'message:new', dto);
      }
      if (result.pushRecipientId) {
        void this.notifications.sendFcm(result.pushRecipientId, { title: 'Nuevo mensaje', body: 'Tienes un nuevo mensaje en Match Room.', path: `/mensajes/${conversationId}`, tag: `message-${conversationId}` });
      }
    }

    return dto;
  }

  async markRead(
    userId: string,
    conversationId: string,
  ): Promise<{ readAt: string }> {
    await this.query.assertParticipant(userId, conversationId);
    const readAt = new Date();

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `
          UPDATE conversation_participants
          SET last_read_at = $3
          WHERE conversation_id = $1 AND user_id = $2
        `,
        [conversationId, userId, readAt],
      );
      await manager.query(
        `
          UPDATE messages
          SET read_at = $3
          WHERE conversation_id = $1
            AND sender_id <> $2
            AND read_at IS NULL
        `,
        [conversationId, userId, readAt],
      );
    });

    const payload = {
      conversationId,
      userId,
      readAt: readAt.toISOString(),
    };
    this.realtime.emitToConversation(conversationId, 'message:read', payload);

    return { readAt: payload.readAt };
  }

  async markDelivered(
    userId: string,
    conversationId: string,
  ): Promise<{ deliveredAt: string }> {
    await this.query.assertParticipant(userId, conversationId);
    const deliveredAt = new Date();

    await this.dataSource.query(
      `
        UPDATE messages
        SET delivered_at = $3
        WHERE conversation_id = $1
          AND sender_id <> $2
          AND delivered_at IS NULL
      `,
      [conversationId, userId, deliveredAt],
    );

    const payload = {
      conversationId,
      userId,
      deliveredAt: deliveredAt.toISOString(),
    };
    this.realtime.emitToConversation(
      conversationId,
      'message:delivered',
      payload,
    );

    return { deliveredAt: payload.deliveredAt };
  }

  async closeBetweenUsers(
    userAId: string,
    userBId: string,
    reason: ConversationClosedReason,
    manager?: EntityManager,
  ): Promise<string[]> {
    const run = async (entityManager: EntityManager): Promise<string[]> => {
      const rows = await entityManager.query<Array<{ id: string }>>(
        `
          UPDATE conversations cv
          SET status = 'closed', closed_reason = $3
          WHERE cv.status = 'active'
            AND EXISTS (
              SELECT 1 FROM conversation_participants cp
              WHERE cp.conversation_id = cv.id AND cp.user_id = $1
            )
            AND EXISTS (
              SELECT 1 FROM conversation_participants cp
              WHERE cp.conversation_id = cv.id AND cp.user_id = $2
            )
          RETURNING cv.id::text AS id
        `,
        [userAId, userBId, reason],
      );

      return rows.map((row) => row.id);
    };

    const closed = manager
      ? await run(manager)
      : await this.dataSource.transaction(run);

    for (const conversationId of closed) {
      this.realtime.emitToConversation(conversationId, 'conversation:closed', {
        conversationId,
        reason,
      });
    }

    return closed;
  }

  async closeForMatch(
    matchId: string,
    reason: ConversationClosedReason,
    manager?: EntityManager,
  ): Promise<void> {
    const run = async (entityManager: EntityManager): Promise<string[]> => {
      const rows = await entityManager.query<Array<{ id: string }>>(
        `
          UPDATE conversations
          SET status = 'closed', closed_reason = $2
          WHERE match_id = $1 AND status = 'active'
          RETURNING id::text AS id
        `,
        [matchId, reason],
      );

      return rows.map((row) => row.id);
    };

    const closed = manager
      ? await run(manager)
      : await this.dataSource.transaction(run);

    for (const conversationId of closed) {
      this.realtime.emitToConversation(conversationId, 'conversation:closed', {
        conversationId,
        reason,
      });
    }
  }

  async assertParticipant(
    userId: string,
    conversationId: string,
  ): Promise<Conversation> {
    return this.query.assertParticipant(userId, conversationId);
  }

  async findConversationByMatch(matchId: string): Promise<Conversation | null> {
    return this.query.findConversationByMatch(matchId);
  }

  /**
   * Starting rental contact and sending messages require an active account
   * with verified email and identity (SCHEMA.md 12.3).
   */
  private async assertVerifiedIdentity(userId: string): Promise<void> {
    const rows = await this.dataSource.query<
      Array<{
        status: string;
        identity_status: string;
        email_verified_at: Date | string | null;
      }>
    >(
      `SELECT status, identity_status, email_verified_at FROM users WHERE id = $1`,
      [userId],
    );

    const user = rows[0];
    if (
      !user ||
      user.status !== 'active' ||
      user.identity_status !== 'verified' ||
      !user.email_verified_at
    ) {
      throw new ForbiddenException(
        'An active account with verified email and identity is required',
      );
    }
  }

  private async assertMatchIsActive(matchId: string): Promise<void> {
    const rows = await this.dataSource.query<Array<{ status: string }>>(
      'SELECT status FROM matches WHERE id = $1',
      [matchId],
    );

    if (rows[0]?.status !== 'active') {
      throw new BadRequestException(
        'Roommate chat is only available while the match is active',
      );
    }
  }

  private async assertChatImage(
    assetId: string,
    userId: string,
  ): Promise<void> {
    const asset = await this.dataSource
      .getRepository(MediaAsset)
      .findOneBy({ id: assetId });

    if (
      !asset ||
      asset.deletedAt !== null ||
      asset.ownerUserId !== userId ||
      asset.kind !== 'chat_image' ||
      asset.moderationStatus !== 'approved'
    ) {
      throw new BadRequestException(
        'mediaAssetId must reference your own approved chat image',
      );
    }
  }

  private toMessageDto(row: MessageRow): ChatMessageDto {
    return {
      id: row.id,
      conversationId: row.conversation_id,
      senderId: row.sender_id,
      clientMessageId: row.client_message_id,
      body: row.body,
      mediaAssetId: row.media_asset_id,
      deliveredAt: row.delivered_at?.toISOString() ?? null,
      readAt: row.read_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    };
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === '23505'
    );
  }

  private async isInAppNotificationEnabled(
    manager: EntityManager,
    userId: string,
    kind: 'new_message',
  ): Promise<boolean> {
    const [row] = await manager.query<Array<{ enabled: boolean }>>(
      `SELECT enabled FROM notification_preferences
       WHERE user_id = $1 AND notification_kind = $2 AND channel = 'in_app'`,
      [userId, kind],
    );
    return row?.enabled ?? true;
  }
}
