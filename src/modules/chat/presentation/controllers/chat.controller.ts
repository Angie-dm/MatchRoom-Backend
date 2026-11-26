import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../../../../common/auth/index.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import {
  ConversationListResponseDto,
  ConversationDetailDto,
  DeliveredReceiptResponseDto,
  ListConversationsQueryDto,
  ListMessagesQueryDto,
  MessageListResponseDto,
  ReadReceiptResponseDto,
  SendMessageDto,
  ChatMessageDto,
} from '../../application/dto/chat.dto.js';
import { ChatService } from '../../application/services/chat.service.js';

@ApiTags('chat')
@Controller()
@UseGuards(SessionGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('properties/:propertyId/conversations')
  @ApiOperation({
    summary: 'Inicia el contacto de renta con el arrendador',
    description:
      'Crea (o reutiliza) la conversación de renta entre el interesado y el ' +
      'arrendador. Requiere cuenta activa con correo e identidad verificados, ' +
      'anuncio activo y ausencia de bloqueo en ambas direcciones.',
  })
  @ApiCreatedResponse({ type: ConversationDetailDto })
  @ApiBadRequestResponse({ description: 'El anuncio no permite contacto.' })
  @ApiForbiddenResponse({ description: 'Identidad no verificada o bloqueo.' })
  @ApiNotFoundResponse({ description: 'Propiedad no encontrada.' })
  startRentalConversation(
    @CurrentUserId() userId: string,
    @Param('propertyId', new ParseUUIDPipe()) propertyId: string,
  ): Promise<ConversationDetailDto> {
    return this.chatService.startRentalConversation(propertyId, userId);
  }

  @Get('conversations')
  @ApiOperation({
    summary: 'Lista las conversaciones del usuario',
    description:
      'Solo participantes. Ordenadas por último mensaje y filtrables por tipo.',
  })
  @ApiOkResponse({ type: ConversationListResponseDto })
  listConversations(
    @CurrentUserId() userId: string,
    @Query() query: ListConversationsQueryDto,
  ): Promise<ConversationListResponseDto> {
    return this.chatService.listConversations(userId, query);
  }

  @Get('conversations/:conversationId')
  @ApiOperation({
    summary: 'Consulta una conversación',
    description:
      'Devuelve cabecera, participantes y resumen. La dirección exacta solo ' +
      'se incluye en conversaciones de renta válidas.',
  })
  @ApiOkResponse({ type: ConversationDetailDto })
  @ApiNotFoundResponse({ description: 'No es participante de la conversación.' })
  getConversation(
    @CurrentUserId() userId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ): Promise<ConversationDetailDto> {
    return this.chatService.getConversation(userId, conversationId);
  }

  @Get('conversations/:conversationId/messages')
  @ApiOperation({
    summary: 'Historial paginado de mensajes',
    description:
      'Cursor opaco sobre (created_at, id). La conversación cerrada conserva ' +
      'su historial.',
  })
  @ApiOkResponse({ type: MessageListResponseDto })
  @ApiNotFoundResponse({ description: 'No es participante de la conversación.' })
  listMessages(
    @CurrentUserId() userId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Query() query: ListMessagesQueryDto,
  ): Promise<MessageListResponseDto> {
    return this.chatService.listMessages(userId, conversationId, query);
  }

  @Post('conversations/:conversationId/messages')
  @ApiOperation({
    summary: 'Envía un mensaje de texto o imagen',
    description:
      'Persiste antes de emitir el evento en tiempo real. `clientMessageId` ' +
      'hace idempotente el reintento. Requiere identidad verificada, ' +
      'participación, conversación activa, match activo (roommate) y' +
      'ausencia de bloqueo.',
  })
  @ApiCreatedResponse({ type: ChatMessageDto })
  @ApiBadRequestResponse({
    description: 'Mensaje vacío, conversación cerrada o imagen no aprobada.',
  })
  @ApiForbiddenResponse({ description: 'Identidad no verificada o bloqueo.' })
  @ApiNotFoundResponse({ description: 'No es participante de la conversación.' })
  @ApiConflictResponse({ description: 'clientMessageId ya registrado.' })
  sendMessage(
    @CurrentUserId() userId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: SendMessageDto,
  ): Promise<ChatMessageDto> {
    return this.chatService.sendMessage(userId, conversationId, dto);
  }

  @Post('conversations/:conversationId/read')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Marca la conversación como leída',
    description:
      'Actualiza `last_read_at` del participante y `read_at` de los mensajes ' +
      'recibidos. Publica el evento `message:read` en tiempo real.',
  })
  @ApiOkResponse({ type: ReadReceiptResponseDto })
  markRead(
    @CurrentUserId() userId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ): Promise<{ readAt: string }> {
    return this.chatService.markRead(userId, conversationId);
  }

  @Post('conversations/:conversationId/delivered')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Marca como entregados los mensajes recibidos',
    description: 'Publica el evento `message:delivered` en tiempo real.',
  })
  @ApiOkResponse({ type: DeliveredReceiptResponseDto })
  markDelivered(
    @CurrentUserId() userId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ): Promise<{ deliveredAt: string }> {
    return this.chatService.markDelivered(userId, conversationId);
  }
}
