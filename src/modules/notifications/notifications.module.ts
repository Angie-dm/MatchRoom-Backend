import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import {
  AuditLog,
  Notification,
  NotificationPreference,
  PushDevice,
} from './domain/entities/index.js';
import { NotificationsController } from './presentation/controllers/notifications.controller.js';
import { NotificationsService } from './application/services/notifications.service.js';

/**
 * Notifications and audit bounded context: user notifications, channel
 * preferences, push registrations and the append-only audit trail.
 */
@Module({
  imports: [
    AccountsModule,
    TypeOrmModule.forFeature([
      Notification,
      NotificationPreference,
      PushDevice,
      AuditLog,
    ]),
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
