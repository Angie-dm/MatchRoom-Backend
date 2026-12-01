import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import type { ProfileVisibility } from '../../domain/entities/privacy-setting.entity.js';

const VISIBILITIES: ProfileVisibility[] = ['everyone', 'verified_only', 'matches_only'];

export class UpdatePrivacySettingsDto {
  @IsOptional() @IsIn(VISIBILITIES)
  profileVisibility?: ProfileVisibility;

  @IsOptional() @IsBoolean()
  showExactAge?: boolean;

  @IsOptional() @IsBoolean()
  showOccupation?: boolean;

  @IsOptional() @IsBoolean()
  showPhoto?: boolean;

  @IsOptional() @IsBoolean()
  appearInSearch?: boolean;

  @IsOptional() @IsBoolean()
  showHousingPreferences?: boolean;

  @IsOptional() @IsBoolean()
  showPropertyInterest?: boolean;
}

export class PrivacySettingsResponseDto {
  profileVisibility: ProfileVisibility;
  showExactAge: boolean;
  showOccupation: boolean;
  showPhoto: boolean;
  appearInSearch: boolean;
  showHousingPreferences: boolean;
  showPropertyInterest: boolean;
  updatedAt: string;
}
