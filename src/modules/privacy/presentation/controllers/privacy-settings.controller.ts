import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { CurrentUserId } from '../../../../common/auth/index.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import { PrivacySettingsResponseDto, UpdatePrivacySettingsDto } from '../../application/dto/privacy-settings.dto.js';
import { PrivacySettingsService } from '../../application/services/privacy-settings.service.js';

@Controller('privacy/me')
@UseGuards(SessionGuard)
export class PrivacySettingsController {
  constructor(private readonly privacy: PrivacySettingsService) {}

  @Get()
  get(@CurrentUserId() userId: string): Promise<PrivacySettingsResponseDto> { return this.privacy.get(userId); }

  @Patch()
  update(@CurrentUserId() userId: string, @Body() patch: UpdatePrivacySettingsDto): Promise<PrivacySettingsResponseDto> { return this.privacy.update(userId, patch); }
}
