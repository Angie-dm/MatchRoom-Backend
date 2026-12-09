import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { MediaAssetsService } from '../../../media/application/services/media-assets.service.js';
import { decodeCursor, encodeCursor } from '../../../../common/pagination/cursor.js';
import {
  Conversation,
  ConversationParticipant,
  type ConversationKind,
} from '../../domain/entities/index.js';
import {
  ChatMessageDto,
  ChatMessagePreviewDto,
  ChatPointDto,
  ChatPropertySummaryDto,
  ChatUserSummaryDto,
  ConversationDetailDto,
  ConversationSummaryDto,
  type ListConversationsQueryDto,
  type ListMessagesQueryDto,
} from '../dto/chat.dto.js';

interface ConversationRow {
  id: string;
  kind: ConversationKind;
  status: 'active' | 'closed';
  closed_reason: 'unmatched' | 'blocked' | 'account_deleted' | null;
  property_id: string | null;
  match_id: string | null;
  last_message_at: Date | null;
  created_at: Date;
  last_read_at: Date | null;
  other_user_id: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_asset_id: string | null;
  unread_count: number;
}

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

interface PropertyRow {
  id: string;
  title: string | null;
  property_type: 'room' | 'apartment' | null;
  rent_amount: string | null;
  currency: string;
  city_name: string | null;
  zone_name: string | null;
  address_exact?: string | null;
  location_exact?: unknown;
}

interface MatchRow {
  id: string;
  status: 'active' | 'unmatched';
  matched_at: Date;
}

interface ParticipantRow {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  photo_asset_id: string | null;
}

@Injectable()
export class ChatQueryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly mediaAssetsService: MediaAssetsService,
  ) {}

  async listConversations(
    userId: string,
    query: ListConversationsQueryDto,
  ): Promise<{ data: ConversationSummaryDto[]; nextCursor: string | null }> {
    const cursor = this.readCursor(query.cursor);
    const rows = await this.dataSource.query<ConversationRow[]>(
      `
        SELECT
          cv.id::text AS id,
          cv.kind,
          cv.status,
          cv.closed_reason,
          cv.property_id::text AS property_id,
          cv.match_id::text AS match_id,
          cv.last_message_at,
          cv.created_at,
          cp.last_read_at,
          op.user_id::text AS other_user_id,
          pr.first_name,
          pr.last_name,
          CASE WHEN COALESCE(ps.show_photo, true) THEN pr.photo_asset_id::text ELSE NULL END AS photo_asset_id,
          (
            SELECT count(*)::int
            FROM messages m
            WHERE m.conversation_id = cv.id
              AND m.sender_id <> $1
              AND m.read_at IS NULL
          ) AS unread_count
        FROM conversations cv
        JOIN conversation_participants cp
          ON cp.conversation_id = cv.id AND cp.user_id = $1
        LEFT JOIN conversation_participants op
          ON op.conversation_id = cv.id AND op.user_id <> $1
        LEFT JOIN profiles pr ON pr.user_id = op.user_id
        LEFT JOIN privacy_settings ps ON ps.user_id = op.user_id
        WHERE ($2::text IS NULL OR cv.kind = $2)
          AND (
            $3::timestamptz IS NULL
            OR (COALESCE(cv.last_message_at, cv.created_at), cv.id)
               < ($3::timestamptz, $4::uuid)
          )
        ORDER BY COALESCE(cv.last_message_at, cv.created_at) DESC, cv.id DESC
        LIMIT $5
      `,
      [
        userId,
        query.kind ?? null,
        cursor?.timestamp ?? null,
        cursor?.id ?? null,
        query.limit + 1,
      ],
    );

    const hasNextPage = rows.length > query.limit;
    const page = hasNextPage ? rows.slice(0, query.limit) : rows;
    const last = page[page.length - 1];
    const nextCursor =
      hasNextPage && last
        ? encodeCursor({
            c: (last.last_message_at ?? last.created_at).toISOString(),
            i: last.id,
          })
        : null;

    return { data: await this.buildSummaries(page), nextCursor };
  }

  async getConversation(
    userId: string,
    conversationId: string,
  ): Promise<ConversationDetailDto> {
    const conversation = await this.assertParticipant(userId, conversationId);
    const rows = await this.dataSource.query<ConversationRow[]>(
      `
        SELECT
          cv.id::text AS id,
          cv.kind,
          cv.status,
          cv.closed_reason,
          cv.property_id::text AS property_id,
          cv.match_id::text AS match_id,
          cv.last_message_at,
          cv.created_at,
          cp.last_read_at,
          op.user_id::text AS other_user_id,
          pr.first_name,
          pr.last_name,
          CASE WHEN COALESCE(ps.show_photo, true) THEN pr.photo_asset_id::text ELSE NULL END AS photo_asset_id,
          (
            SELECT count(*)::int
            FROM messages m
            WHERE m.conversation_id = cv.id
              AND m.sender_id <> $1
              AND m.read_at IS NULL
          ) AS unread_count
        FROM conversations cv
        JOIN conversation_participants cp
          ON cp.conversation_id = cv.id AND cp.user_id = $1
        LEFT JOIN conversation_participants op
          ON op.conversation_id = cv.id AND op.user_id <> $1
        LEFT JOIN profiles pr ON pr.user_id = op.user_id
        LEFT JOIN privacy_settings ps ON ps.user_id = op.user_id
        WHERE cv.id = $2
      `,
      [userId, conversationId],
    );

    const [summary] = await this.buildSummaries(rows);
    if (!summary) {
      throw new NotFoundException('Conversation not found');
    }

    const participants = await this.getParticipants(conversationId);
    const detail: ConversationDetailDto = Object.assign(
      new ConversationDetailDto(),
      summary,
      {
        participants,
        lastReadAt: rows[0]?.last_read_at?.toISOString() ?? null,
      },
    );

    if (conversation.kind === 'rental' && conversation.propertyId) {
      detail.property = await this.getPropertySummary(
        conversation.propertyId,
        true,
      );
    }

    return detail;
  }

  async listMessages(
    userId: string,
    conversationId: string,
    query: ListMessagesQueryDto,
  ): Promise<{ data: ChatMessageDto[]; nextCursor: string | null }> {
    await this.assertParticipant(userId, conversationId);

    const cursor = this.readCursor(query.cursor);
    const rows = await this.dataSource.query<MessageRow[]>(
      `
        SELECT
          m.id::text AS id,
          m.conversation_id::text AS conversation_id,
          m.sender_id::text AS sender_id,
          m.client_message_id::text AS client_message_id,
          m.body,
          m.media_asset_id::text AS media_asset_id,
          m.delivered_at,
          m.read_at,
          m.created_at
        FROM messages m
        WHERE m.conversation_id = $1
          AND (
            $2::timestamptz IS NULL
            OR (m.created_at, m.id) < ($2::timestamptz, $3::uuid)
          )
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT $4
      `,
      [
        conversationId,
        cursor?.timestamp ?? null,
        cursor?.id ?? null,
        query.limit + 1,
      ],
    );

    const hasNextPage = rows.length > query.limit;
    const page = hasNextPage ? rows.slice(0, query.limit) : rows;
    const oldest = page[page.length - 1];
    const nextCursor =
      hasNextPage && oldest
        ? encodeCursor({
            c: oldest.created_at.toISOString(),
            i: oldest.id,
          })
        : null;

    return {
      data: page.slice().reverse().map((row) => this.toMessageDto(row)),
      nextCursor,
    };
  }

  async assertParticipant(
    userId: string,
    conversationId: string,
  ): Promise<Conversation> {
    const conversation = await this.dataSource
      .getRepository(Conversation)
      .findOneBy({ id: conversationId });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    const count = await this.dataSource
      .getRepository(ConversationParticipant)
      .count({
        where: { conversationId, userId },
      });

    if (count === 0) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  async getParticipants(
    conversationId: string,
  ): Promise<ChatUserSummaryDto[]> {
    const rows = await this.dataSource.query<ParticipantRow[]>(
      `
        SELECT
          cp.user_id::text AS user_id,
          pr.first_name,
          pr.last_name,
          CASE WHEN COALESCE(ps.show_photo, true) THEN pr.photo_asset_id::text ELSE NULL END AS photo_asset_id
        FROM conversation_participants cp
        LEFT JOIN profiles pr ON pr.user_id = cp.user_id
        LEFT JOIN privacy_settings ps ON ps.user_id = cp.user_id
        WHERE cp.conversation_id = $1
        ORDER BY cp.joined_at ASC, cp.user_id ASC
      `,
      [conversationId],
    );

    const photoUrls = await this.mediaAssetsService.getApprovedProfilePhotoUrls(
      rows.map((row) => row.photo_asset_id).filter((id): id is string => id !== null),
    );
    return rows.map((row) => ({
      userId: row.user_id,
      firstName: row.first_name,
      lastName: row.last_name,
      photoAssetId: row.photo_asset_id,
      photoViewUrl: row.photo_asset_id ? photoUrls.get(row.photo_asset_id) ?? null : null,
    }));
  }

  async findConversationByMatch(matchId: string): Promise<Conversation | null> {
    return this.dataSource
      .getRepository(Conversation)
      .findOneBy({ matchId });
  }

  async findConversationByRental(
    propertyId: string,
    initiatorUserId: string,
  ): Promise<Conversation | null> {
    return this.dataSource.getRepository(Conversation).findOneBy({
      propertyId,
      initiatorUserId,
    });
  }

  async isBlocked(userAId: string, userBId: string): Promise<boolean> {
    const rows = await this.dataSource.query<Array<{ exists: boolean }>>(
      `
        SELECT EXISTS (
          SELECT 1
          FROM user_blocks
          WHERE (blocker_id = $1 AND blocked_id = $2)
             OR (blocker_id = $2 AND blocked_id = $1)
        ) AS exists
      `,
      [userAId, userBId],
    );

    return rows[0]?.exists === true;
  }

  async getRentalProperty(propertyId: string): Promise<{
    id: string;
    landlordId: string;
    status: string;
    deletedAt: Date | null;
  } | null> {
    const rows = await this.dataSource.query<
      Array<{
        id: string;
        landlord_id: string;
        status: string;
        deleted_at: Date | null;
      }>
    >(
      `
        SELECT id::text AS id, landlord_id::text AS landlord_id, status, deleted_at
        FROM properties
        WHERE id = $1
      `,
      [propertyId],
    );

    const row = rows[0];
    return row
      ? {
          id: row.id,
          landlordId: row.landlord_id,
          status: row.status,
          deletedAt: row.deleted_at,
        }
      : null;
  }

  private async buildSummaries(
    rows: ConversationRow[],
  ): Promise<ConversationSummaryDto[]> {
    if (rows.length === 0) {
      return [];
    }

    const conversationIds = rows.map((row) => row.id);
    const propertyIds = [
      ...new Set(
        rows
          .map((row) => row.property_id)
          .filter((id): id is string => id !== null),
      ),
    ];
    const matchIds = [
      ...new Set(
        rows
          .map((row) => row.match_id)
          .filter((id): id is string => id !== null),
      ),
    ];

    const [lastMessages, properties, matches] = await Promise.all([
      this.dataSource.query<MessageRow[]>(
        `
          SELECT DISTINCT ON (m.conversation_id)
            m.id::text AS id,
            m.conversation_id::text AS conversation_id,
            m.sender_id::text AS sender_id,
            m.client_message_id::text AS client_message_id,
            m.body,
            m.media_asset_id::text AS media_asset_id,
            m.delivered_at,
            m.read_at,
            m.created_at
          FROM messages m
          WHERE m.conversation_id = ANY($1::uuid[])
          ORDER BY m.conversation_id, m.created_at DESC, m.id DESC
        `,
        [conversationIds],
      ),
      this.getPropertySummaries(propertyIds),
      this.getMatchSummaries(matchIds),
    ]);

    const lastMessageByConversation = new Map(
      lastMessages.map((message) => [message.conversation_id, message]),
    );
    const propertyById = new Map(
      properties.map((property) => [property.id, property]),
    );
    const matchById = new Map(matches.map((match) => [match.id, match]));

    const photoUrls = await this.mediaAssetsService.getApprovedProfilePhotoUrls(
      rows.map((row) => row.photo_asset_id).filter((id): id is string => id !== null),
    );
    return rows.map((row) => {
      const lastMessage = lastMessageByConversation.get(row.id);

      return {
        id: row.id,
        kind: row.kind,
        status: row.status,
        closedReason: row.closed_reason,
        lastMessageAt: row.last_message_at?.toISOString() ?? null,
        createdAt: row.created_at.toISOString(),
        otherUser: row.other_user_id
          ? {
              userId: row.other_user_id,
              firstName: row.first_name,
              lastName: row.last_name,
              photoAssetId: row.photo_asset_id,
              photoViewUrl: row.photo_asset_id ? photoUrls.get(row.photo_asset_id) ?? null : null,
            }
          : null,
        lastMessage: lastMessage
          ? this.toPreviewDto(lastMessage)
          : null,
        unreadCount: row.unread_count,
        property: row.property_id
          ? propertyById.get(row.property_id) ?? null
          : null,
        match: row.match_id ? matchById.get(row.match_id) ?? null : null,
      };
    });
  }

  private async getPropertySummaries(
    propertyIds: string[],
  ): Promise<ChatPropertySummaryDto[]> {
    if (propertyIds.length === 0) {
      return [];
    }

    const rows = await this.dataSource.query<PropertyRow[]>(
      `
        SELECT
          p.id::text AS id,
          p.title,
          p.property_type,
          p.rent_amount,
          p.currency,
          c.name AS city_name,
          z.name AS zone_name
        FROM properties p
        LEFT JOIN cities c ON c.id = p.city_id
        LEFT JOIN zones z ON z.id = p.zone_id
        WHERE p.id = ANY($1::uuid[])
      `,
      [propertyIds],
    );

    return rows.map((row) => this.toPropertyDto(row));
  }

  private async getPropertySummary(
    propertyId: string,
    includeExactLocation: boolean,
  ): Promise<ChatPropertySummaryDto | null> {
    const rows = await this.dataSource.query<PropertyRow[]>(
      `
        SELECT
          p.id::text AS id,
          p.title,
          p.property_type,
          p.rent_amount,
          p.currency,
          c.name AS city_name,
          z.name AS zone_name,
          p.address_exact,
          p.location_exact::text AS location_exact
        FROM properties p
        LEFT JOIN cities c ON c.id = p.city_id
        LEFT JOIN zones z ON z.id = p.zone_id
        WHERE p.id = $1
      `,
      [propertyId],
    );

    const row = rows[0];
    if (!row) {
      return null;
    }

    const dto = this.toPropertyDto(row);
    if (includeExactLocation) {
      dto.addressExact = row.address_exact ?? null;
      dto.locationExact = this.parsePoint(row.location_exact);
    }

    return dto;
  }

  private async getMatchSummaries(
    matchIds: string[],
  ): Promise<Array<{ id: string; status: 'active' | 'unmatched'; matchedAt: string }>> {
    if (matchIds.length === 0) {
      return [];
    }

    const rows = await this.dataSource.query<MatchRow[]>(
      `
        SELECT id::text AS id, status, matched_at
        FROM matches
        WHERE id = ANY($1::uuid[])
      `,
      [matchIds],
    );

    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      matchedAt: row.matched_at.toISOString(),
    }));
  }

  private toPropertyDto(row: PropertyRow): ChatPropertySummaryDto {
    return {
      id: row.id,
      title: row.title,
      propertyType: row.property_type,
      rentAmount: row.rent_amount,
      currency: row.currency,
      cityName: row.city_name,
      zoneName: row.zone_name,
    };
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

  private toPreviewDto(row: MessageRow): ChatMessagePreviewDto {
    return {
      id: row.id,
      senderId: row.sender_id,
      body: row.body,
      mediaAssetId: row.media_asset_id,
      createdAt: row.created_at.toISOString(),
    };
  }

  private parsePoint(value: unknown): ChatPointDto | null {
    if (value === null || value === undefined) {
      return null;
    }

    if (typeof value === 'string') {
      const match = /^\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.exec(
        value.trim(),
      );
      return match
        ? { longitude: Number(match[1]), latitude: Number(match[2]) }
        : null;
    }

    if (typeof value === 'object') {
      const point = value as {
        x?: number;
        y?: number;
        latitude?: number;
        longitude?: number;
      };
      if (typeof point.latitude === 'number' && typeof point.longitude === 'number') {
        return { latitude: point.latitude, longitude: point.longitude };
      }
      if (typeof point.x === 'number' && typeof point.y === 'number') {
        return { longitude: point.x, latitude: point.y };
      }
    }

    return null;
  }

  private readCursor(
    rawCursor: string | undefined,
  ): { timestamp: string; id: string } | undefined {
    const payload = decodeCursor(rawCursor);
    if (!payload) {
      return undefined;
    }

    const timestamp = payload.c;
    const id = payload.i;

    if (typeof timestamp !== 'string' || typeof id !== 'string' || !isUUID(id)) {
      throw new BadRequestException('Invalid pagination cursor');
    }

    return { timestamp, id };
  }
}
