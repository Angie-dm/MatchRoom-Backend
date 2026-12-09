import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProfileCompletenessService } from './application/services/profile-completeness.service.js';
import { ProfilesService } from './application/services/profiles.service.js';
import { PublicProfilesService } from './application/services/public-profiles.service.js';
import {
  HousingPreference,
  HousingPreferenceAmenity,
  LifestyleProfile,
  Profile,
  RoommatePreference,
  UserPreferredZone,
} from './domain/entities/index.js';
import { ProfilesController } from './presentation/controllers/profiles.controller.js';
import { AccountsModule } from '../accounts/accounts.module.js';
import { MediaModule } from '../media/media.module.js';

/**
 * Profiles bounded context: public profile plus lifestyle, roommate and
 * housing preferences used by the compatibility engine.
 */
@Module({
  imports: [
    forwardRef(() => AccountsModule),
    forwardRef(() => MediaModule),
    TypeOrmModule.forFeature([
      Profile,
      LifestyleProfile,
      RoommatePreference,
      HousingPreference,
      UserPreferredZone,
      HousingPreferenceAmenity,
    ]),
  ],
  controllers: [ProfilesController],
  providers: [
    ProfilesService,
    ProfileCompletenessService,
    PublicProfilesService,
  ],
  exports: [ProfilesService, PublicProfilesService],
})
export class ProfilesModule {}
