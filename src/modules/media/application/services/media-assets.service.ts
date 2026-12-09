import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { In } from 'typeorm';
import { Property, PropertyPhoto } from '../../../properties/domain/entities/index.js';
import { MediaAsset } from '../../domain/entities/index.js';
import type {
  CloudinaryMediaKind,
  CreateCloudinaryUploadSignatureDto,
  MediaAssetResponseDto,
  RegisterCloudinaryAssetDto,
} from '../dto/cloudinary-upload.dto.js';
import { CloudinaryService } from './cloudinary.service.js';

@Injectable()
export class MediaAssetsService {
  constructor(
    @InjectRepository(MediaAsset)
    private readonly mediaAssetRepository: Repository<MediaAsset>,
    @InjectRepository(Property)
    private readonly propertyRepository: Repository<Property>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async createUploadSignature(userId: string, dto: CreateCloudinaryUploadSignatureDto) {
    this.assertSignatureRequest(dto.kind, dto.propertyId);
    if (dto.kind === 'property_photo') await this.assertOwnProperty(dto.propertyId!, userId);
    return this.cloudinaryService.createUploadSignature(userId, dto.kind);
  }

  async registerUploadedAsset(userId: string, dto: RegisterCloudinaryAssetDto): Promise<MediaAssetResponseDto> {
    this.assertRegistrationRequest(dto);
    if (dto.kind === 'property_photo') await this.assertOwnProperty(dto.propertyId!, userId);

    const verified = await this.cloudinaryService.verifyUploadedImage(
      userId,
      dto.kind,
      dto.publicId,
      dto.version,
      dto.signature,
    );

    let asset: MediaAsset;
    try {
      asset = await this.dataSource.transaction(async (manager) => {
        const assets = manager.getRepository(MediaAsset);
        const existing = await assets.findOneBy({ storageKey: verified.publicId });
        if (existing) {
          if (existing.ownerUserId !== userId || existing.kind !== dto.kind) {
            throw new ConflictException('This uploaded asset is already registered');
          }
          return existing;
        }

        if (dto.kind === 'property_photo') {
          // Lock the listing row so position and cover changes for the same
          // property serialize without requiring a new database constraint.
          await this.assertOwnProperty(dto.propertyId!, userId, manager, true);
          const photos = manager.getRepository(PropertyPhoto);
          const occupiedPosition = await photos.existsBy({
            propertyId: dto.propertyId!,
            position: dto.position!,
          });
          if (occupiedPosition) {
            throw new ConflictException('This property photo position is already in use');
          }
        }

        const created = await assets.save(
          assets.create({
            ownerUserId: userId,
            kind: dto.kind,
            storageKey: verified.publicId,
            mimeType: verified.mimeType,
            sizeBytes: verified.sizeBytes,
            width: verified.width,
            height: verified.height,
            // Only the backend reaches this point after ownership, Cloudinary
            // response-signature, and provider-resource verification succeed.
            // The signed upload contract admits profile and property photos only.
            moderationStatus: 'approved',
            moderationReason: null,
            deletedAt: null,
          }),
        );

        if (dto.kind === 'property_photo') {
          const photos = manager.getRepository(PropertyPhoto);
          if (dto.isCover) {
            await photos.update({ propertyId: dto.propertyId!, isCover: true }, { isCover: false });
          }
          await photos.save(photos.create({
            propertyId: dto.propertyId!,
            assetId: created.id,
            position: dto.position!,
            isCover: dto.isCover ?? false,
          }));
        }

        return created;
      });
    } catch (error) {
      await this.deleteUnregisteredCloudinaryImage(verified.publicId);
      throw error;
    }

    return this.toResponse(asset);
  }

  async getOwnAsset(userId: string, assetId: string): Promise<MediaAssetResponseDto> {
    return this.toResponse(await this.findOwnActiveAsset(userId, assetId));
  }

  async listOwnPropertyPhotos(
    userId: string,
    propertyId: string,
  ): Promise<Array<MediaAssetResponseDto & { position: number; isCover: boolean }>> {
    await this.assertOwnProperty(propertyId, userId);
    const rows = await this.dataSource
      .getRepository(PropertyPhoto)
      .createQueryBuilder('photo')
      .innerJoin(MediaAsset, 'asset', 'asset.id = photo.assetId')
      .select('photo.position', 'position')
      .addSelect('photo.isCover', 'isCover')
      .addSelect('asset.id', 'id')
      .addSelect('asset.kind', 'kind')
      .addSelect('asset.mimeType', 'mimeType')
      .addSelect('asset.sizeBytes', 'sizeBytes')
      .addSelect('asset.width', 'width')
      .addSelect('asset.height', 'height')
      .addSelect('asset.moderationStatus', 'moderationStatus')
      .addSelect('asset.storageKey', 'storageKey')
      .where('photo.propertyId = :propertyId', { propertyId })
      .andWhere('asset.ownerUserId = :userId', { userId })
      .andWhere('asset.deletedAt IS NULL')
      .orderBy('photo.position', 'ASC')
      .getRawMany<{
        position: number;
        isCover: boolean;
        id: string;
        kind: CloudinaryMediaKind;
        mimeType: MediaAsset['mimeType'];
        sizeBytes: number;
        width: number | null;
        height: number | null;
        moderationStatus: MediaAsset['moderationStatus'];
        storageKey: string;
      }>();
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes),
      width: row.width,
      height: row.height,
      moderationStatus: row.moderationStatus,
      viewUrl: this.cloudinaryService.viewUrl(row.storageKey),
      position: Number(row.position),
      isCover: Boolean(row.isCover),
    }));
  }

  async getApprovedProfilePhotoUrls(assetIds: string[]): Promise<Map<string, string>> {
    if (assetIds.length === 0) return new Map();
    const assets = await this.mediaAssetRepository.findBy({
      id: In([...new Set(assetIds)]),
      kind: 'profile_photo',
      moderationStatus: 'approved',
    });
    return new Map(
      assets
        .filter((asset) => asset.deletedAt === null)
        .map((asset) => [asset.id, this.cloudinaryService.viewUrl(asset.storageKey)]),
    );
  }

  async getApprovedPropertyPhotos(propertyIds: string[]): Promise<Map<string, Array<{
    id: string;
    position: number;
    isCover: boolean;
    viewUrl: string;
  }>>> {
    if (propertyIds.length === 0) return new Map();
    const rows = await this.dataSource
      .getRepository(PropertyPhoto)
      .createQueryBuilder('photo')
      .innerJoin(MediaAsset, 'asset', 'asset.id = photo.assetId')
      .select('photo.propertyId', 'propertyId')
      .addSelect('photo.assetId', 'id')
      .addSelect('photo.position', 'position')
      .addSelect('photo.isCover', 'isCover')
      .addSelect('asset.storageKey', 'storageKey')
      .where('photo.propertyId IN (:...propertyIds)', {
        propertyIds: [...new Set(propertyIds)],
      })
      .andWhere("asset.kind = 'property_photo'")
      .andWhere("asset.moderationStatus = 'approved'")
      .andWhere('asset.deletedAt IS NULL')
      .orderBy('photo.position', 'ASC')
      .getRawMany<{
        propertyId: string;
        id: string;
        position: number;
        isCover: boolean;
        storageKey: string;
      }>();
    const byProperty = new Map<string, Array<{ id: string; position: number; isCover: boolean; viewUrl: string }>>();
    for (const row of rows) {
      const photos = byProperty.get(row.propertyId) ?? [];
      photos.push({
        id: row.id,
        position: Number(row.position),
        isCover: Boolean(row.isCover),
        viewUrl: this.cloudinaryService.viewUrl(row.storageKey),
      });
      byProperty.set(row.propertyId, photos);
    }
    return byProperty;
  }

  /**
   * Returns active property photos for the owning landlord only. Unlike the
   * public projection, this deliberately includes assets awaiting moderation
   * so the owner can manage the photos they uploaded.
   */
  async getOwnPropertyPhotos(
    userId: string,
    propertyIds: string[],
  ): Promise<Map<string, Array<{
    id: string;
    position: number;
    isCover: boolean;
    viewUrl: string;
  }>>> {
    if (propertyIds.length === 0) return new Map();

    const rows = await this.dataSource
      .getRepository(PropertyPhoto)
      .createQueryBuilder('photo')
      .innerJoin(MediaAsset, 'asset', 'asset.id = photo.assetId')
      .innerJoin(Property, 'property', 'property.id = photo.propertyId')
      .select('photo.propertyId', 'propertyId')
      .addSelect('photo.assetId', 'id')
      .addSelect('photo.position', 'position')
      .addSelect('photo.isCover', 'isCover')
      .addSelect('asset.storageKey', 'storageKey')
      .where('photo.propertyId IN (:...propertyIds)', {
        propertyIds: [...new Set(propertyIds)],
      })
      .andWhere('property.landlordId = :userId', { userId })
      .andWhere('property.deletedAt IS NULL')
      .andWhere('asset.ownerUserId = :userId', { userId })
      .andWhere("asset.kind = 'property_photo'")
      .andWhere('asset.deletedAt IS NULL')
      .orderBy('photo.position', 'ASC')
      .getRawMany<{
        propertyId: string;
        id: string;
        position: number;
        isCover: boolean;
        storageKey: string;
      }>();

    const byProperty = new Map<string, Array<{ id: string; position: number; isCover: boolean; viewUrl: string }>>();
    for (const row of rows) {
      const photos = byProperty.get(row.propertyId) ?? [];
      photos.push({
        id: row.id,
        position: Number(row.position),
        isCover: Boolean(row.isCover),
        viewUrl: this.cloudinaryService.viewUrl(row.storageKey),
      });
      byProperty.set(row.propertyId, photos);
    }
    return byProperty;
  }

  async deleteOwnAsset(userId: string, assetId: string): Promise<void> {
    // Commit the application state first. If that transaction fails, no call
    // is made to Cloudinary, so an active database asset can never point to a
    // file that was already removed from the provider.
    const asset = await this.dataSource.transaction(async (manager) => {
      const assets = manager.getRepository(MediaAsset);
      const candidate = await assets.findOneBy({ id: assetId, ownerUserId: userId });
      if (!candidate || candidate.deletedAt) {
        throw new NotFoundException('Media asset not found');
      }
      await manager.getRepository(PropertyPhoto).delete({ assetId: candidate.id });
      await assets.update(
        { id: candidate.id, ownerUserId: userId },
        { deletedAt: new Date() },
      );
      return candidate;
    });
    await this.cloudinaryService.deleteImage(asset.storageKey);
  }

  private async findOwnActiveAsset(userId: string, assetId: string): Promise<MediaAsset> {
    const asset = await this.mediaAssetRepository.findOneBy({ id: assetId, ownerUserId: userId });
    if (!asset || asset.deletedAt) throw new NotFoundException('Media asset not found');
    return asset;
  }

  private async assertOwnProperty(
    propertyId: string,
    userId: string,
    manager?: DataSource['manager'],
    lock = false,
  ): Promise<void> {
    const repository = manager?.getRepository(Property) ?? this.propertyRepository;
    const property = lock
      ? await repository
          .createQueryBuilder('property')
          .setLock('pessimistic_write')
          .where('property.id = :propertyId', { propertyId })
          .andWhere('property.landlordId = :userId', { userId })
          .andWhere('property.deletedAt IS NULL')
          .getOne()
      : await repository.findOneBy({ id: propertyId, landlordId: userId });
    if (!property || property.deletedAt) throw new NotFoundException('Property not found');
  }

  private async deleteUnregisteredCloudinaryImage(publicId: string): Promise<void> {
    try {
      const registered = await this.mediaAssetRepository.existsBy({ storageKey: publicId });
      if (!registered) {
        await this.cloudinaryService.deleteImage(publicId);
      }
    } catch {
      // Preserve the original database error. No metadata was persisted, and
      // a future provider cleanup can safely target this random key.
    }
  }

  private assertSignatureRequest(kind: CloudinaryMediaKind, propertyId?: string): void {
    if (kind === 'property_photo' && !propertyId) {
      throw new BadRequestException('Property images require a property');
    }
    if (kind === 'profile_photo' && propertyId) {
      throw new BadRequestException('Profile images cannot be assigned to a property');
    }
  }

  private assertRegistrationRequest(dto: RegisterCloudinaryAssetDto): void {
    this.assertSignatureRequest(dto.kind, dto.propertyId);
    if (dto.kind === 'property_photo' && dto.position === undefined) {
      throw new BadRequestException('Property images require a position');
    }
    if (dto.kind === 'profile_photo' && (dto.position !== undefined || dto.isCover !== undefined)) {
      throw new BadRequestException('Profile images cannot include property photo fields');
    }
  }

  private toResponse(asset: MediaAsset): MediaAssetResponseDto {
    return {
      id: asset.id,
      kind: asset.kind as CloudinaryMediaKind,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      width: asset.width,
      height: asset.height,
      moderationStatus: asset.moderationStatus,
      viewUrl: this.cloudinaryService.viewUrl(asset.storageKey),
    };
  }
}
