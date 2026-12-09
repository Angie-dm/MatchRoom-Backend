import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export const CLOUDINARY_MEDIA_KINDS = ['profile_photo', 'property_photo'] as const;
export type CloudinaryMediaKind = (typeof CLOUDINARY_MEDIA_KINDS)[number];

export class CreateCloudinaryUploadSignatureDto {
  @IsIn(CLOUDINARY_MEDIA_KINDS)
  kind: CloudinaryMediaKind;

  /** Required only for a property image and checked against the current owner. */
  @IsOptional()
  @IsUUID('all')
  propertyId?: string;
}

/** Values returned by Cloudinary after a direct signed image upload. */
export class RegisterCloudinaryAssetDto {
  @IsIn(CLOUDINARY_MEDIA_KINDS)
  kind: CloudinaryMediaKind;

  @IsString()
  @IsNotEmpty()
  publicId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @IsString()
  @IsNotEmpty()
  signature: string;

  /** Required only for property_photo. */
  @IsOptional()
  @IsUUID('all')
  propertyId?: string;

  /** Required only for property_photo. Positions are kept in the existing table. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(15)
  position?: number;

  @IsOptional()
  @IsBoolean()
  isCover?: boolean;
}

export class CloudinaryUploadSignatureResponseDto {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  resourceType: 'image';
  allowedFormats: string;
  overwrite: false;
  uploadUrl: string;
}

export class MediaAssetResponseDto {
  id: string;
  kind: CloudinaryMediaKind;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  width: number | null;
  height: number | null;
  moderationStatus: 'pending' | 'approved' | 'rejected';
  viewUrl: string;
}

export class PropertyPhotoAssetResponseDto extends MediaAssetResponseDto {
  position: number;
  isCover: boolean;
}
