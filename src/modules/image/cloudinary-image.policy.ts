import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { userImageFolder } from './cloudinary.config';

const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;
const VERSION_SEGMENT = /^v\d+$/;

export interface ImageReference {
  imageUrl?: string | null;
  imagePublicId?: string | null;
}

/**
 * Verifies that image references synced by a client point to our Cloudinary
 * cloud and to the folder generated for that user.
 */
@Injectable()
export class CloudinaryImagePolicy {
  private readonly cloudName: string;

  constructor(configService: ConfigService) {
    const cloudName = configService.get<string>('CLOUDINARY_CLOUD_NAME');
    if (!cloudName) {
      throw new Error('CLOUDINARY_CLOUD_NAME is required');
    }
    this.cloudName = cloudName;
  }

  isOwnedPublicId(userId: string, publicId: string): boolean {
    const prefix = `${userImageFolder(userId)}/`;
    if (!publicId.startsWith(prefix)) return false;
    return SAFE_SEGMENT.test(publicId.slice(prefix.length));
  }

  /** Returns the public id embedded in an owned delivery URL, or null. */
  ownedPublicIdFromUrl(userId: string, imageUrl: string): string | null {
    let url: URL;
    try {
      url = new URL(imageUrl);
    } catch {
      return null;
    }
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    const segments = url.pathname.split('/').filter(Boolean);
    const [cloud, resourceType, deliveryType, ...rest] = segments;
    if (
      cloud !== this.cloudName ||
      resourceType !== 'image' ||
      deliveryType !== 'upload'
    ) {
      return null;
    }
    if (rest.length > 0 && VERSION_SEGMENT.test(rest[0])) {
      rest.shift();
    }
    const path = rest.join('/');
    const publicId = path.replace(/\.(jpe?g|png|webp)$/i, '');
    return this.isOwnedPublicId(userId, publicId) ? publicId : null;
  }

  /** True when every non-null reference belongs to the user. */
  isOwned(userId: string, ref: ImageReference): boolean {
    const { imageUrl, imagePublicId } = ref;
    if (imagePublicId && !this.isOwnedPublicId(userId, imagePublicId)) {
      return false;
    }
    if (imageUrl) {
      const urlPublicId = this.ownedPublicIdFromUrl(userId, imageUrl);
      if (!urlPublicId || (imagePublicId && urlPublicId !== imagePublicId)) {
        return false;
      }
    }
    return true;
  }

  /** Throws 400 unless every non-null reference belongs to the user. */
  assertOwned(userId: string, ref: ImageReference): void {
    if (!this.isOwned(userId, ref)) {
      throw new BadRequestException('La imagen no pertenece a tu cuenta');
    }
  }
}
