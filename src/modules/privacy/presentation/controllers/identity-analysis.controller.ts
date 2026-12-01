import { BadRequestException, Controller, Post, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CurrentUserId } from '../../../../common/auth/index.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import type { IdentityAnalysisResponseDto } from '../../application/dto/identity-analysis.dto.js';
import { IdentityAnalysisService } from '../../application/services/identity-analysis.service.js';
import type { UploadedIdentityImage } from '../../application/services/identity-analysis.service.js';

@Controller('identity-analysis/me')
@UseGuards(SessionGuard)
export class IdentityAnalysisController {
  constructor(private readonly analysis: IdentityAnalysisService) {}

  @Post()
  @UseInterceptors(FilesInterceptor('images', 2, { limits: { fileSize: 6 * 1024 * 1024, files: 2 } }))
  analyze(@CurrentUserId() userId: string, @UploadedFiles() images: unknown): Promise<IdentityAnalysisResponseDto> {
    if (!Array.isArray(images) || images.length !== 2) throw new BadRequestException('Adjunta una imagen frontal y una posterior.');
    return this.analysis.analyze(userId, images[0] as UploadedIdentityImage, images[1] as UploadedIdentityImage);
  }
}
