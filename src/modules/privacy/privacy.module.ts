import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityVerification, PrivacyRequest, PrivacySetting } from './domain/entities/index.js';
import { PrivacySettingsController } from './presentation/controllers/privacy-settings.controller.js';
import { PrivacySettingsService } from './application/services/privacy-settings.service.js';
import { AccountsModule } from '../accounts/accounts.module.js';
import { Profile } from '../profiles/domain/entities/profile.entity.js';
import { User } from '../accounts/domain/entities/user.entity.js';
import { IdentityAnalysisService } from './application/services/identity-analysis.service.js';
import { IdentityAnalysisController } from './presentation/controllers/identity-analysis.controller.js';
import { DiditIdentityVerificationController } from './presentation/controllers/didit-identity-verification.controller.js';
import { DiditIdentityVerificationService } from './application/services/didit-identity-verification.service.js';

/**
 * Privacy bounded context: visibility settings, data-subject requests and
 * identity-verification attempts.
 */
@Module({
  imports: [
    AccountsModule,
    TypeOrmModule.forFeature([
      PrivacySetting,
      PrivacyRequest,
      IdentityVerification,
      Profile,
      User,
    ]),
  ],
  controllers: [PrivacySettingsController, IdentityAnalysisController, DiditIdentityVerificationController],
  providers: [PrivacySettingsService, IdentityAnalysisService, DiditIdentityVerificationService],
  exports: [PrivacySettingsService],
})
export class PrivacyModule {}
