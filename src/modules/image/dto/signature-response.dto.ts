import { ApiProperty } from '@nestjs/swagger';

export class SignatureResponseDto {
  @ApiProperty({
    example: 'abc123xyz',
    description: 'Cloudinary signature for upload authentication',
  })
  signature: string;

  @ApiProperty({
    example: 1730000000,
    description: 'Unix timestamp when the signature was generated',
  })
  timestamp: number;

  @ApiProperty({
    example: '123456789012345',
    description: 'Cloudinary API key',
  })
  apiKey: string;

  @ApiProperty({
    example: 'my-cloud-name',
    description: 'Cloudinary cloud name',
  })
  cloudName: string;

  @ApiProperty({
    example: 'users/3b6efa53-e23f-4bda-adf5-29ae714acac4/analysis',
    description: 'Cloudinary folder where images will be stored',
  })
  folder: string;

  @ApiProperty({
    example: 'analysis_73583dc2-e179-4931-b495-1f85c1382152',
    description: 'Public ID for the image in Cloudinary',
  })
  publicId: string;

  @ApiProperty({
    example: 'https://api.cloudinary.com/v1_1/my-cloud-name/image/upload',
    description: 'URL to upload the image to',
  })
  uploadUrl: string;

  @ApiProperty({
    example: false,
    description: 'Signed: existing images are never overwritten',
  })
  overwrite: boolean;

  @ApiProperty({
    example: 'jpg,jpeg,png,webp',
    description: 'Signed: formats Cloudinary will accept',
  })
  allowedFormats: string;

  @ApiProperty({
    example: 10485760,
    description: 'Maximum image size the client must enforce before upload',
  })
  maxFileSizeBytes: number;

  @ApiProperty({
    example: {
      allowed_formats: 'jpg,jpeg,png,webp',
      folder: 'users/3b6efa53-e23f-4bda-adf5-29ae714acac4/analysis',
      overwrite: 'false',
      public_id: 'analysis_73583dc2-e179-4931-b495-1f85c1382152',
      timestamp: '1730000000',
    },
    description:
      'Exact multipart fields to send to uploadUrl together with file, api_key and signature',
  })
  uploadParams: Record<string, string>;
}
