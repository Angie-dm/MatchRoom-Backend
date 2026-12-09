import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ListProfilesQueryDto } from '../../../profiles/application/dto/list-profiles-query.dto.js';
import { PublicProfileResponseDto } from '../../../profiles/application/dto/public-profile-response.dto.js';
import type { InterestAction, MatchStatus } from '../../domain/entities/index.js';

export const INTEREST_ACTIONS: readonly InterestAction[] = [
  'interested',
  'dismissed',
];

export const MATCH_STATUSES: readonly MatchStatus[] = ['active', 'unmatched'];

/** Discovery reuses the central discoverable-profiles query from ProfilesModule. */
export class ListRoommatesQueryDto extends ListProfilesQueryDto {}

export class CreateInterestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  targetUserId: string;

  @ApiPropertyOptional({ enum: INTEREST_ACTIONS, default: 'interested' })
  @IsOptional()
  @IsIn(INTEREST_ACTIONS)
  action: InterestAction = 'interested';
}

export class InterestResponseDto {
  @ApiProperty({ enum: INTEREST_ACTIONS })
  action: InterestAction;

  @ApiProperty({ description: 'Interés mutuo que generó un match.' })
  matched: boolean;

  @ApiProperty({ format: 'uuid', nullable: true })
  matchId: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  conversationId: string | null;

  @ApiProperty({ minimum: 0 })
  dailyRemaining: number;
}

export class ListInterestsQueryDto {
  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 50;
}

export class PendingInterestDto {
  @ApiProperty({ type: PublicProfileResponseDto })
  profile: PublicProfileResponseDto;

  @ApiProperty({ format: 'date-time' })
  interestedAt: string;
}

export class PendingInterestListResponseDto {
  @ApiProperty({ type: [PendingInterestDto] })
  data: PendingInterestDto[];
}

export class ListMatchesQueryDto {
  @ApiPropertyOptional({ enum: MATCH_STATUSES, default: 'active' })
  @IsOptional()
  @IsIn(MATCH_STATUSES)
  status: MatchStatus = 'active';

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

export class MatchUserDto {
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

export class MatchResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: MATCH_STATUSES })
  status: MatchStatus;

  @ApiProperty({ format: 'date-time' })
  matchedAt: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  unmatchedAt: string | null;

  @ApiProperty({ type: MatchUserDto })
  otherUser: MatchUserDto;

  @ApiProperty({ format: 'uuid', nullable: true })
  conversationId: string | null;
}

export class MatchListResponseDto {
  @ApiProperty({ type: [MatchResponseDto] })
  data: MatchResponseDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;
}
