import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentUserId } from '../../../../common/auth/index.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import { DiditIdentityVerificationService, type DiditIdentityStatus } from '../../application/services/didit-identity-verification.service.js';

@Controller('identity-verification/me')
@UseGuards(SessionGuard)
export class DiditIdentityVerificationController {
  constructor(private readonly verification: DiditIdentityVerificationService) {}
  @Get() status(@CurrentUserId() userId: string): Promise<DiditIdentityStatus> { return this.verification.status(userId); }
  @Post('session') createSession(@CurrentUserId() userId: string): Promise<DiditIdentityStatus> { return this.verification.createSession(userId); }
}
