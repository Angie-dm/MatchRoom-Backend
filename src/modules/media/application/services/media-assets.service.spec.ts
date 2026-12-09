import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { MediaAssetsService } from './media-assets.service.js';

const userId = '00000000-0000-4000-8000-000000000001';
const propertyId = '00000000-0000-4000-8000-000000000002';
const assetId = '00000000-0000-4000-8000-000000000003';
const publicId = `matchroom/property_photo/${userId}/00000000-0000-4000-8000-000000000004`;

function createService(options?: {
  occupied?: boolean;
  trace?: string[];
  ownPhotoRows?: Array<{
    propertyId: string;
    id: string;
    position: number;
    isCover: boolean;
    storageKey: string;
  }>;
}) {
  const mediaRepository = {
    findOneBy: vi.fn(),
    existsBy: vi.fn().mockResolvedValue(false),
  };
  const propertyRepository = {
    findOneBy: vi.fn().mockResolvedValue({ id: propertyId, deletedAt: null }),
  };
  const propertyQuery = {
    setLock: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    getOne: vi.fn().mockResolvedValue({ id: propertyId, deletedAt: null }),
  };
  propertyQuery.setLock.mockReturnValue(propertyQuery);
  propertyQuery.where.mockReturnValue(propertyQuery);
  propertyQuery.andWhere.mockReturnValue(propertyQuery);
  const photoQuery = {
    innerJoin: vi.fn(),
    select: vi.fn(),
    addSelect: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    getRawMany: vi.fn().mockResolvedValue(options?.ownPhotoRows ?? []),
  };
  photoQuery.innerJoin.mockReturnValue(photoQuery);
  photoQuery.select.mockReturnValue(photoQuery);
  photoQuery.addSelect.mockReturnValue(photoQuery);
  photoQuery.where.mockReturnValue(photoQuery);
  photoQuery.andWhere.mockReturnValue(photoQuery);
  photoQuery.orderBy.mockReturnValue(photoQuery);
  const assetStore = {
    findOneBy: vi.fn().mockResolvedValue(null),
    create: vi.fn((value) => value),
    save: vi.fn((value) => value),
    update: vi.fn(),
  };
  const photoStore = {
    existsBy: vi.fn().mockResolvedValue(options?.occupied ?? false),
    update: vi.fn(),
    save: vi.fn(),
    create: vi.fn((value) => value),
    delete: vi.fn(),
  };
  const manager = {
    getRepository: vi.fn((entity: { name: string }) => {
      if (entity.name === 'MediaAsset') return assetStore;
      if (entity.name === 'PropertyPhoto') return photoStore;
      return { createQueryBuilder: vi.fn(() => propertyQuery) };
    }),
  };
  const dataSource = {
    transaction: vi.fn(async (work: (transactionManager: typeof manager) => unknown) => work(manager)),
    getRepository: vi.fn(() => ({ createQueryBuilder: vi.fn(() => photoQuery) })),
  };
  const cloudinary = {
    verifyUploadedImage: vi.fn().mockResolvedValue({
      publicId,
      mimeType: 'image/png',
      sizeBytes: 120,
      width: 10,
      height: 12,
    }),
    deleteImage: vi.fn(async () => options?.trace?.push('cloudinary')),
    viewUrl: vi.fn().mockReturnValue('https://example.test/image'),
  };
  return {
    service: new MediaAssetsService(
      mediaRepository as never,
      propertyRepository as never,
      dataSource as never,
      cloudinary as never,
    ),
    mediaRepository,
    assetStore,
    photoStore,
    photoQuery,
    cloudinary,
  };
}

describe('MediaAssetsService', () => {
  it.each(['profile_photo', 'property_photo'] as const)(
    'automatically approves a verified %s upload',
    async (kind) => {
      const { service, assetStore } = createService();

      await service.registerUploadedAsset(userId, {
        kind,
        ...(kind === 'property_photo' ? { propertyId, position: 1 } : {}),
        publicId,
        version: 1,
        signature: 'provider-signature',
      });

      expect(assetStore.create).toHaveBeenCalledWith(expect.objectContaining({
        kind,
        moderationStatus: 'approved',
      }));
    },
  );

  it('rejects an occupied property position before creating another media asset', async () => {
    const { service, assetStore, cloudinary } = createService({ occupied: true });

    await expect(service.registerUploadedAsset(userId, {
      kind: 'property_photo',
      propertyId,
      position: 1,
      publicId,
      version: 1,
      signature: 'provider-signature',
    })).rejects.toBeInstanceOf(ConflictException);

    expect(assetStore.save).not.toHaveBeenCalled();
    expect(cloudinary.deleteImage).toHaveBeenCalledWith(publicId);
  });

  it('commits the soft deletion before asking Cloudinary to remove the file', async () => {
    const trace: string[] = [];
    const { service, assetStore, photoStore, cloudinary } = createService({ trace });
    assetStore.findOneBy.mockResolvedValue({
      id: assetId,
      ownerUserId: userId,
      storageKey: publicId,
      deletedAt: null,
    });
    assetStore.update.mockImplementation(async () => trace.push('database'));

    await service.deleteOwnAsset(userId, assetId);

    expect(photoStore.delete).toHaveBeenCalledWith({ assetId });
    expect(cloudinary.deleteImage).toHaveBeenCalledWith(publicId);
    expect(trace).toEqual(['database', 'cloudinary']);
  });

  it('returns pending owner photos for a private property list without adding a public moderation filter', async () => {
    const { service, photoQuery } = createService({
      ownPhotoRows: [{
        propertyId,
        id: assetId,
        position: 1,
        isCover: true,
        storageKey: publicId,
      }],
    });

    const result = await service.getOwnPropertyPhotos(userId, [propertyId]);

    expect(result.get(propertyId)).toEqual([{
      id: assetId,
      position: 1,
      isCover: true,
      viewUrl: 'https://example.test/image',
    }]);
    expect(photoQuery.andWhere).toHaveBeenCalledWith(
      'property.landlordId = :userId',
      { userId },
    );
    expect(photoQuery.andWhere).not.toHaveBeenCalledWith(
      "asset.moderationStatus = 'approved'",
    );
  });
});
