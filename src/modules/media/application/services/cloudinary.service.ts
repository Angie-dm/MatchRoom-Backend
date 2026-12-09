import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { randomUUID } from 'node:crypto';
import { env } from '../../../../config/env.js';
import type { MediaMimeType } from '../../domain/entities/index.js';
import type {
  CloudinaryMediaKind,
  CloudinaryUploadSignatureResponseDto,
} from '../dto/cloudinary-upload.dto.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_FORMATS = 'jpg,jpeg,png,webp';
const FORMAT_TO_MIME: Record<string, MediaMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export type VerifiedCloudinaryImage = {
  publicId: string;
  mimeType: MediaMimeType;
  sizeBytes: number;
  width: number | null;
  height: number | null;
};

/** Cloudinary credentials stay in the API process; the browser only gets a short-lived signature. */
@Injectable()
export class CloudinaryService {
  private readonly configured = Boolean(
    env.CLOUDINARY_CLOUD_NAME &&
      env.CLOUDINARY_API_KEY &&
      env.CLOUDINARY_API_SECRET,
  );

  constructor() {
    if (this.configured) {
      cloudinary.config({
        cloud_name: env.CLOUDINARY_CLOUD_NAME!,
        api_key: env.CLOUDINARY_API_KEY!,
        api_secret: env.CLOUDINARY_API_SECRET!,
        secure: true,
      });
    }
  }

  createUploadSignature(
    userId: string,
    kind: CloudinaryMediaKind,
  ): CloudinaryUploadSignatureResponseDto {
    this.assertConfigured();
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = this.folderFor(userId, kind);
    const publicId = randomUUID();
    const signature = cloudinary.utils.api_sign_request(
      {
        allowed_formats: ALLOWED_FORMATS,
        folder,
        overwrite: false,
        public_id: publicId,
        timestamp,
      },
      env.CLOUDINARY_API_SECRET!,
    );

    return {
      cloudName: env.CLOUDINARY_CLOUD_NAME!,
      apiKey: env.CLOUDINARY_API_KEY!,
      timestamp,
      signature,
      folder,
      publicId,
      resourceType: 'image',
      allowedFormats: ALLOWED_FORMATS,
      overwrite: false,
      uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    };
  }

  async verifyUploadedImage(
    userId: string,
    kind: CloudinaryMediaKind,
    publicId: string,
    version: number,
    signature: string,
  ): Promise<VerifiedCloudinaryImage> {
    this.assertConfigured();
    if (!this.isExpectedPublicId(userId, kind, publicId)) {
      throw new BadGatewayException('Cloudinary returned an invalid asset key');
    }
    const verifyResponseSignature = (
      cloudinary.utils as typeof cloudinary.utils & {
        verify_api_response_signature: (
          responsePublicId: string,
          responseVersion: number,
          responseSignature: string,
        ) => boolean;
      }
    ).verify_api_response_signature;
    if (!verifyResponseSignature(publicId, version, signature)) {
      throw new BadGatewayException('Cloudinary upload response signature is invalid');
    }

    try {
      const resource = await cloudinary.api.resource(publicId, {
        resource_type: 'image',
      });
      const format = String(resource.format ?? '').toLowerCase();
      const mimeType = FORMAT_TO_MIME[format];
      const sizeBytes = Number(resource.bytes);
      const width = this.optionalDimension(resource.width);
      const height = this.optionalDimension(resource.height);

      if (
        resource.public_id !== publicId ||
        resource.resource_type !== 'image' ||
        Number(resource.version) !== version ||
        !mimeType ||
        !Number.isInteger(sizeBytes) ||
        sizeBytes < 1 ||
        sizeBytes > MAX_IMAGE_BYTES
      ) {
        throw new BadGatewayException('The uploaded image does not meet the media requirements');
      }
      return { publicId, mimeType, sizeBytes, width, height };
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      throw new BadGatewayException('Cloudinary could not verify the uploaded image');
    }
  }

  viewUrl(publicId: string): string {
    this.assertConfigured();
    return cloudinary.url(publicId, {
      resource_type: 'image',
      secure: true,
      type: 'upload',
    });
  }

  async deleteImage(publicId: string): Promise<void> {
    this.assertConfigured();
    try {
      const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
        invalidate: true,
      });
      if (result.result !== 'ok' && result.result !== 'not found') {
        throw new Error('Cloudinary did not delete the image');
      }
    } catch {
      throw new BadGatewayException('Cloudinary could not delete the image');
    }
  }

  private assertConfigured(): void {
    if (!this.configured) {
      throw new ServiceUnavailableException('Image upload service is not configured');
    }
  }

  private folderFor(userId: string, kind: CloudinaryMediaKind): string {
    return `matchroom/${kind}/${userId}`;
  }

  private isExpectedPublicId(userId: string, kind: CloudinaryMediaKind, publicId: string): boolean {
    const prefix = `${this.folderFor(userId, kind)}/`;
    const fileName = publicId.slice(prefix.length);
    return publicId.startsWith(prefix) && /^[0-9a-f-]{36}$/i.test(fileName);
  }

  private optionalDimension(value: unknown): number | null {
    const dimension = Number(value);
    return Number.isInteger(dimension) && dimension > 0 ? dimension : null;
  }
}
