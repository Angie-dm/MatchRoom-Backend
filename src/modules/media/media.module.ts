import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountsModule } from '../accounts/accounts.module.js';
import { Property } from '../properties/domain/entities/index.js';
import { MediaAssetsService } from './application/services/media-assets.service.js';
import { CloudinaryService } from './application/services/cloudinary.service.js';
import { MediaAsset } from './domain/entities/index.js';
import { MediaController } from './presentation/controllers/media.controller.js';

/**
 * Media bounded context: metadata for uploaded files. Binary content lives in
 * object storage; this context only tracks ownership and moderation state.
 */
@Module({
  imports: [
    forwardRef(() => AccountsModule),
    TypeOrmModule.forFeature([MediaAsset, Property]),
  ],
  controllers: [MediaController],
  providers: [CloudinaryService, MediaAssetsService],
  exports: [MediaAssetsService],
})
export class MediaModule {}
