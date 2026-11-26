import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { MatchingModule } from '../matching/matching.module.js';
import { SafetyService } from './application/services/safety.service.js';
import { Report, UserBlock } from './domain/entities/index.js';
import { SafetyController } from './presentation/controllers/safety.controller.js';

/**
 * Safety bounded context: blocks and moderation reports.
 */
@Module({
  imports: [
    AccountsModule,
    ChatModule,
    MatchingModule,
    TypeOrmModule.forFeature([UserBlock, Report]),
  ],
  controllers: [SafetyController],
  providers: [SafetyService],
  exports: [SafetyService],
})
export class SafetyModule {}
