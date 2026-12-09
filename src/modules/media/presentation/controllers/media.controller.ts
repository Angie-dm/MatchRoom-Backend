import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../../../../common/auth/index.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import {
  CloudinaryUploadSignatureResponseDto,
  CreateCloudinaryUploadSignatureDto,
  MediaAssetResponseDto,
  RegisterCloudinaryAssetDto,
  PropertyPhotoAssetResponseDto,
} from '../../application/dto/cloudinary-upload.dto.js';
import { MediaAssetsService } from '../../application/services/media-assets.service.js';

@ApiTags('media')
@Controller('media')
@UseGuards(SessionGuard)
export class MediaController {
  constructor(private readonly mediaAssetsService: MediaAssetsService) {}

  @Post('upload-signatures')
  @ApiOperation({ summary: 'Genera una firma Cloudinary limitada para una imagen propia' })
  @ApiOkResponse({ type: CloudinaryUploadSignatureResponseDto })
  @ApiBadRequestResponse({ description: 'Tipo de imagen o datos de propiedad inválidos.' })
  @ApiNotFoundResponse({ description: 'La propiedad no pertenece al usuario.' })
  @ApiServiceUnavailableResponse({ description: 'Cloudinary no está configurado.' })
  createUploadSignature(
    @CurrentUserId() userId: string,
    @Body() dto: CreateCloudinaryUploadSignatureDto,
  ): Promise<CloudinaryUploadSignatureResponseDto> {
    return this.mediaAssetsService.createUploadSignature(userId, dto);
  }

  @Post('assets')
  @ApiOperation({ summary: 'Verifica y registra una imagen cargada directamente en Cloudinary' })
  @ApiCreatedResponse({ type: MediaAssetResponseDto })
  @ApiBadRequestResponse({ description: 'La imagen no cumple formato, tamaño o tipo permitido.' })
  @ApiBadGatewayResponse({ description: 'Cloudinary no pudo verificar la carga.' })
  @ApiServiceUnavailableResponse({ description: 'Cloudinary no está configurado.' })
  registerAsset(
    @CurrentUserId() userId: string,
    @Body() dto: RegisterCloudinaryAssetDto,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaAssetsService.registerUploadedAsset(userId, dto);
  }

  @Get('properties/:propertyId/assets')
  @ApiOperation({ summary: 'Lista fotografías propias de un alojamiento con posiciones registradas' })
  @ApiOkResponse({ type: [PropertyPhotoAssetResponseDto] })
  @ApiNotFoundResponse({ description: 'La propiedad no pertenece al usuario.' })
  listOwnPropertyPhotos(
    @CurrentUserId() userId: string,
    @Param('propertyId', new ParseUUIDPipe()) propertyId: string,
  ): Promise<PropertyPhotoAssetResponseDto[]> {
    return this.mediaAssetsService.listOwnPropertyPhotos(userId, propertyId);
  }

  @Get('assets/:assetId')
  @ApiOperation({ summary: 'Obtiene metadatos y URL de visualización de una imagen propia' })
  @ApiOkResponse({ type: MediaAssetResponseDto })
  @ApiNotFoundResponse({ description: 'El activo no existe, fue eliminado o no pertenece al usuario.' })
  getOwnAsset(
    @CurrentUserId() userId: string,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<MediaAssetResponseDto> {
    return this.mediaAssetsService.getOwnAsset(userId, assetId);
  }

  @Delete('assets/:assetId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Elimina de forma segura una imagen propia' })
  @ApiNoContentResponse({ description: 'El archivo se invalidó y el activo se marcó eliminado.' })
  @ApiNotFoundResponse({ description: 'El activo no existe, fue eliminado o no pertenece al usuario.' })
  deleteOwnAsset(
    @CurrentUserId() userId: string,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<void> {
    return this.mediaAssetsService.deleteOwnAsset(userId, assetId);
  }
}
