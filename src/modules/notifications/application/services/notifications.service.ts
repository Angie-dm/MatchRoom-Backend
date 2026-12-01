import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { IsNull, Repository } from 'typeorm';
import { env } from '../../../../config/env.js';
import { Notification } from '../../domain/entities/notification.entity.js';
import { NotificationPreference } from '../../domain/entities/notification-preference.entity.js';
import { PushDevice } from '../../domain/entities/push-device.entity.js';
import type { FcmTokenStatusDto, ListNotificationsDto, NotificationListResponseDto, NotificationPreferencesResponseDto, NotificationResponseDto, UpdateNotificationPreferencesDto } from '../dto/notifications.dto.js';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly messaging: Messaging | null;

  constructor(@InjectRepository(Notification) private readonly notifications: Repository<Notification>, @InjectRepository(NotificationPreference) private readonly preferences: Repository<NotificationPreference>, @InjectRepository(PushDevice) private readonly devices: Repository<PushDevice>) {
    this.messaging = this.createMessaging();
  }

  async registerFcmToken(userId: string, token: string): Promise<FcmTokenStatusDto> {
    this.requireFirebase();
    await this.devices.upsert({ userId, platform: 'web', token, p256dh: null, auth: null, expiresAt: null, revokedAt: null, lastSeenAt: new Date(), updatedAt: new Date() }, ['token']);
    return { subscribed: true };
  }

  async removeFcmToken(userId: string, token: string): Promise<void> {
    await this.devices.createQueryBuilder().update(PushDevice).set({ revokedAt: new Date(), updatedAt: new Date() }).where('user_id = :userId', { userId }).andWhere('platform = :platform', { platform: 'web' }).andWhere('token = :token', { token }).execute();
  }

  async fcmTokenStatus(userId: string, token?: string): Promise<FcmTokenStatusDto> {
    return { subscribed: await this.devices.exists({ where: { userId, platform: 'web', ...(token ? { token } : {}), revokedAt: IsNull() } }) };
  }

  async sendFcm(userId: string, input: { title: string; body: string; path: string; tag: string }): Promise<void> {
    if (!this.messaging) return;
    const devices = await this.devices.find({ where: { userId, platform: 'web', revokedAt: IsNull() } });
    if (!devices.length) return;
    try {
      const result = await this.messaging.sendEachForMulticast({ tokens: devices.map((device) => device.token), data: input });
      const acceptedWithMessageId = result.responses.filter((response) => Boolean(response.messageId)).length;
      this.logger.log(`FCM delivery for user ${userId}: ${result.successCount} accepted (${acceptedWithMessageId} message IDs), ${result.failureCount} failed`);
      const invalidTokens = result.responses.flatMap((response, index) => {
        const code = response.error?.code;
        return code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token' ? [devices[index].token] : [];
      });
      if (invalidTokens.length) await this.devices.createQueryBuilder().update(PushDevice).set({ revokedAt: new Date(), updatedAt: new Date() }).where('token IN (:...tokens)', { tokens: invalidTokens }).execute();
    } catch (error) {
      this.logger.warn(`FCM delivery failed for user ${userId}: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  private createMessaging(): Messaging | null {
    if (!env.FIREBASE_PROJECT_ID) return null;
    try {
      // Application Default Credentials carry the authoritative Google project.
      // Do not override it with a stale local project value, otherwise FCM
      // rejects valid browser tokens with messaging/mismatched-credential.
      const app = getApps()[0] ?? initializeApp({ credential: applicationDefault() });
      return getMessaging(app);
    } catch (error) {
      this.logger.error(`Firebase Admin could not initialize: ${error instanceof Error ? error.message : 'unknown error'}`);
      return null;
    }
  }

  private requireFirebase(): void {
    if (!this.messaging) throw new ServiceUnavailableException('Firebase Cloud Messaging service is not available');
  }

  async getPreferences(userId: string): Promise<NotificationPreferencesResponseDto> {
    const rows = await this.preferences.find({ where: { userId, channel: 'in_app' } });
    const enabled = new Map(rows.map((row) => [row.notificationKind, row.enabled]));
    return { newMatch: enabled.get('new_match') ?? true, newMessage: enabled.get('new_message') ?? true };
  }

  async updatePreferences(userId: string, patch: UpdateNotificationPreferencesDto): Promise<NotificationPreferencesResponseDto> {
    const entries = Object.entries(patch) as Array<['newMatch' | 'newMessage', boolean]>;
    for (const [key, enabled] of entries) {
      if (enabled === undefined) continue;
      const notificationKind = key === 'newMatch' ? 'new_match' : 'new_message';
      await this.preferences.upsert({ userId, notificationKind, channel: 'in_app', enabled }, ['userId', 'notificationKind', 'channel']);
    }
    return this.getPreferences(userId);
  }

  async list(userId: string, query: ListNotificationsDto): Promise<NotificationListResponseDto> {
    const where = query.unreadOnly ? { userId, readAt: IsNull() } : { userId };
    const [rows, unreadCount] = await Promise.all([
      this.notifications.find({ where, order: { createdAt: 'DESC' }, take: query.limit }),
      this.notifications.count({ where: { userId, readAt: IsNull() } }),
    ]);
    return { data: rows.map((item) => this.response(item)), unreadCount };
  }

  async markRead(userId: string, notificationId: string): Promise<NotificationResponseDto> {
    const notification = await this.notifications.findOne({ where: { id: notificationId, userId } });
    if (!notification) throw new NotFoundException('Notification not found');
    if (!notification.readAt) {
      notification.readAt = new Date();
      await this.notifications.save(notification);
    }
    return this.response(notification);
  }

  async markAllRead(userId: string): Promise<void> {
    await this.notifications.createQueryBuilder().update(Notification).set({ readAt: new Date() }).where('user_id = :userId', { userId }).andWhere('read_at IS NULL').execute();
  }

  private response(item: Notification): NotificationResponseDto {
    return { id: item.id, kind: item.kind, data: item.data, readAt: item.readAt?.toISOString() ?? null, createdAt: item.createdAt.toISOString() };
  }
}
