import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import type {
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from '../../domain/entities/index.js';

export const REPORT_TARGET_TYPES: readonly ReportTargetType[] = [
  'user',
  'property',
  'message',
];

export const REPORT_REASONS: readonly ReportReason[] = [
  'fraud',
  'duplicate',
  'false_info',
  'inappropriate_content',
  'harassment',
  'other',
];

export class CreateReportDto {
  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  @IsIn(REPORT_TARGET_TYPES)
  targetType: ReportTargetType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  targetUserId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  targetPropertyId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  targetMessageId?: string;

  @ApiProperty({ enum: REPORT_REASONS })
  @IsIn(REPORT_REASONS)
  reason: ReportReason;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  comment?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Asset propio de tipo `report_evidence`.',
  })
  @IsOptional()
  @IsUUID()
  evidenceAssetId?: string;
}

export class BlockedUserDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ nullable: true })
  firstName: string | null;

  @ApiProperty({ nullable: true })
  lastName: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  photoAssetId: string | null;

  @ApiProperty({ format: 'date-time' })
  blockedAt: string;
}

export class BlockedUsersResponseDto {
  @ApiProperty({ type: [BlockedUserDto] })
  data: BlockedUserDto[];
}

export class BlockResponseDto {
  @ApiProperty({ format: 'uuid' })
  blockedUserId: string;

  @ApiProperty({ format: 'date-time' })
  blockedAt: string;
}

export class ReportResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  targetType: ReportTargetType;

  @ApiProperty({ enum: REPORT_REASONS })
  reason: ReportReason;

  @ApiProperty({ enum: ['open', 'in_review', 'resolved', 'dismissed'] })
  status: ReportStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export class SafetyGuideSectionDto {
  @ApiProperty()
  title: string;

  @ApiProperty({ type: [String] })
  items: string[];
}

export class SafetyGuideDto {
  @ApiProperty()
  title: string;

  @ApiProperty({ type: [SafetyGuideSectionDto] })
  sections: SafetyGuideSectionDto[];
}
