import type { ConfigService } from '@nestjs/config';

export const CLOUDINARY_ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp'];
export const CLOUDINARY_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export function readCloudinaryCredentials(
  configService: ConfigService,
): CloudinaryCredentials {
  const cloudName = configService.get<string>('CLOUDINARY_CLOUD_NAME');
  const apiKey = configService.get<string>('CLOUDINARY_API_KEY');
  const apiSecret = configService.get<string>('CLOUDINARY_API_SECRET');
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are required',
    );
  }
  return { cloudName, apiKey, apiSecret };
}

/** Server-generated folder every upload of a user is confined to. */
export function userImageFolder(userId: string): string {
  return `users/${userId}/analysis`;
}
