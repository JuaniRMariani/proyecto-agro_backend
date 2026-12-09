import { registerDecorator, type ValidationOptions } from 'class-validator';

const CLOUDINARY_HOST = 'res.cloudinary.com';

/**
 * True for an https delivery URL on res.cloudinary.com under our own cloud.
 * Fails closed when CLOUDINARY_CLOUD_NAME is not configured.
 */
export function isOwnCloudinaryImageUrl(
  value: unknown,
  cloudName: string | undefined = process.env.CLOUDINARY_CLOUD_NAME,
): boolean {
  if (typeof value !== 'string' || !cloudName) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== CLOUDINARY_HOST ||
    url.port ||
    url.username ||
    url.password
  ) {
    return false;
  }
  return url.pathname.split('/').filter(Boolean)[0] === cloudName;
}

/** Accepts null/undefined only when combined with @IsOptional(). */
export function IsCloudinaryImageUrl(options?: ValidationOptions) {
  return (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'isCloudinaryImageUrl',
      target: target.constructor,
      propertyName,
      options: {
        message: 'La URL de la imagen no es válida',
        ...options,
      },
      validator: {
        validate: (value: unknown) => isOwnCloudinaryImageUrl(value),
      },
    });
  };
}
