import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type {
  ConversationClosedReason,
  ConversationKind,
  ConversationStatus,
} from '../../domain/entities/index.js';

export const CONVERSATION_KINDS: readonly ConversationKind[] = [
  'roommate',
  'rental',
];

export class ListConversationsQueryDto {
  @ApiPropertyOptional({ enum: CONVERSATION_KINDS })
  @IsOptional()
  @IsIn(CONVERSATION_KINDS)
  kind?: ConversationKind;

  @ApiPropertyOptional({
    description: 'Cursor opaco devuelto en `nextCursor` por la página anterior.',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}

export class ListMessagesQueryDto {
  @ApiPropertyOptional({
    description:
      'Cursor opaco devuelto en `nextCursor`. La primera página devuelve los ' +
      'mensajes más recientes; el cursor permite cargar los anteriores.',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 30;
}

export class SendMessageDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Identificador generado por el cliente. Repetir el mismo valor con el ' +
      'mismo remitente devuelve el mensaje ya guardado (idempotencia).',
  })
  @IsUUID()
  clientMessageId: string;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Asset propio de tipo chat_image y ya aprobado.',
  })
  @IsOptional()
  @IsUUID()
  mediaAssetId?: string;
}

export class ChatPointDto {
  @ApiProperty()
  latitude: number;

  @ApiProperty()
  longitude: number;
}

export class ChatUserSummaryDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ nullable: true })
  firstName: string | null;

  @ApiProperty({ nullable: true })
  lastName: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  photoAssetId: string | null;

  @ApiProperty({ type: String, nullable: true })
  photoViewUrl: string | null;
}

export class ChatPropertySummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ nullable: true })
  title: string | null;

  @ApiProperty({ enum: ['room', 'apartment'], nullable: true })
  propertyType: 'room' | 'apartment' | null;

  @ApiProperty({ nullable: true, example: '4500.00' })
  rentAmount: string | null;

  @ApiProperty({ example: 'MXN' })
  currency: string;

  @ApiProperty({ nullable: true })
  cityName: string | null;

  @ApiProperty({ nullable: true })
  zoneName: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Solo se incluye en conversaciones de renta, donde ambos participantes ' +
      'están autorizados a ver la ubicación exacta.',
  })
  addressExact?: string | null;

  @ApiPropertyOptional({ type: ChatPointDto, nullable: true })
  locationExact?: ChatPointDto | null;
}

export class ChatMatchSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: ['active', 'unmatched'] })
  status: 'active' | 'unmatched';

  @ApiProperty({ format: 'date-time' })
  matchedAt: string;
}

export class ChatMessagePreviewDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  senderId: string;

  @ApiProperty({ nullable: true })
  body: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  mediaAssetId: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export class ChatMessageDto extends ChatMessagePreviewDto {
  @ApiProperty({ format: 'uuid' })
  conversationId: string;

  @ApiProperty({ format: 'uuid' })
  clientMessageId: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  deliveredAt: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  readAt: string | null;
}

export class ConversationSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: CONVERSATION_KINDS })
  kind: ConversationKind;

  @ApiProperty({ enum: ['active', 'closed'] })
  status: ConversationStatus;

  @ApiProperty({
    enum: ['unmatched', 'blocked', 'account_deleted'],
    nullable: true,
  })
  closedReason: ConversationClosedReason | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  lastMessageAt: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ type: ChatUserSummaryDto, nullable: true })
  otherUser: ChatUserSummaryDto | null;

  @ApiProperty({ type: ChatMessagePreviewDto, nullable: true })
  lastMessage: ChatMessagePreviewDto | null;

  @ApiProperty({ minimum: 0 })
  unreadCount: number;

  @ApiProperty({ type: ChatPropertySummaryDto, nullable: true })
  property: ChatPropertySummaryDto | null;

  @ApiProperty({ type: ChatMatchSummaryDto, nullable: true })
  match: ChatMatchSummaryDto | null;
}

export class ConversationDetailDto extends ConversationSummaryDto {
  @ApiProperty({ type: [ChatUserSummaryDto] })
  participants: ChatUserSummaryDto[];

  @ApiProperty({ format: 'date-time', nullable: true })
  lastReadAt: string | null;
}

export class ConversationListResponseDto {
  @ApiProperty({ type: [ConversationSummaryDto] })
  data: ConversationSummaryDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;
}

export class MessageListResponseDto {
  @ApiProperty({ type: [ChatMessageDto] })
  data: ChatMessageDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;
}

export class ReadReceiptResponseDto {
  @ApiProperty({ format: 'date-time' })
  readAt: string;
}

export class DeliveredReceiptResponseDto {
  @ApiProperty({ format: 'date-time' })
  deliveredAt: string;
}

export class ConversationJoinDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  conversationId: string;
}

export class MessageReadEventDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  conversationId: string;
}
