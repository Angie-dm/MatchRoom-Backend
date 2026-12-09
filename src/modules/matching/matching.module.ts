import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MediaModule } from '../media/media.module.js';
import { MatchingService } from './application/services/matching.service.js';
import { Match, UserInterest } from './domain/entities/index.js';
import { MatchingController } from './presentation/controllers/matching.controller.js';

/**
 * Matching bounded context: one-way interest signals and the resulting
 * mutual match. Discovery is delegated to ProfilesModule.
 */
@Module({
  imports: [
    forwardRef(() => ProfilesModule),
    AccountsModule,
    ChatModule,
    NotificationsModule,
    MediaModule,
    TypeOrmModule.forFeature([UserInterest, Match]),
  ],
  controllers: [MatchingController],
  providers: [MatchingService],
  exports: [MatchingService],
})
export class MatchingModule {}
