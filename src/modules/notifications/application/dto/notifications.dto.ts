import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { NotificationKind } from '../../domain/entities/notification.entity.js';

export class ListNotificationsDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unreadOnly?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;
}

export class NotificationResponseDto {
  id: string;
  kind: NotificationKind;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export class NotificationListResponseDto {
  data: NotificationResponseDto[];
  unreadCount: number;
}

export class UpdateNotificationPreferencesDto {
  @IsOptional() @IsBoolean()
  newMatch?: boolean;

  @IsOptional() @IsBoolean()
  newMessage?: boolean;
}

export class NotificationPreferencesResponseDto {
  newMatch: boolean;
  newMessage: boolean;
}

export class RegisterFcmTokenDto {
  @IsString()
  @MaxLength(4096)
  token: string;
}

export class FcmTokenStatusDto {
  subscribed: boolean;
}

export class UnregisterFcmTokenDto {
  @IsString()
  @MaxLength(4096)
  token: string;
}
