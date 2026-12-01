import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../../../../common/auth/index.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import { FcmTokenStatusDto, ListNotificationsDto, NotificationListResponseDto, NotificationPreferencesResponseDto, NotificationResponseDto, RegisterFcmTokenDto, UnregisterFcmTokenDto, UpdateNotificationPreferencesDto } from '../../application/dto/notifications.dto.js';
import { NotificationsService } from '../../application/services/notifications.service.js';

@ApiTags('notifications')
@Controller('notifications')
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('preferences/me')
  preferences(@CurrentUserId() userId: string): Promise<NotificationPreferencesResponseDto> {
    return this.notifications.getPreferences(userId);
  }

  @Patch('preferences/me')
  updatePreferences(@CurrentUserId() userId: string, @Body() patch: UpdateNotificationPreferencesDto): Promise<NotificationPreferencesResponseDto> {
    return this.notifications.updatePreferences(userId, patch);
  }

  @Get('push/subscription/me')
  pushSubscription(@CurrentUserId() userId: string, @Headers('x-fcm-token') token?: string): Promise<FcmTokenStatusDto> { return this.notifications.fcmTokenStatus(userId, token); }

  @Post('push/subscription')
  registerPushSubscription(@CurrentUserId() userId: string, @Body() input: RegisterFcmTokenDto): Promise<FcmTokenStatusDto> { return this.notifications.registerFcmToken(userId, input.token); }

  @Delete('push/subscription')
  @HttpCode(204)
  async removePushSubscription(@CurrentUserId() userId: string, @Body() input: UnregisterFcmTokenDto): Promise<void> { await this.notifications.removeFcmToken(userId, input.token); }

  @Get()
  list(@CurrentUserId() userId: string, @Query() query: ListNotificationsDto): Promise<NotificationListResponseDto> {
    return this.notifications.list(userId, query);
  }

  @Post(':notificationId/read')
  markRead(@CurrentUserId() userId: string, @Param('notificationId', new ParseUUIDPipe()) notificationId: string): Promise<NotificationResponseDto> {
    return this.notifications.markRead(userId, notificationId);
  }

  @Post('read-all')
  @HttpCode(204)
  async markAllRead(@CurrentUserId() userId: string): Promise<void> {
    await this.notifications.markAllRead(userId);
  }
}
