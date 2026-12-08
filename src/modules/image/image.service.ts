import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v2 as cloudinary } from 'cloudinary';
import { BodyConditionScore } from '../cow/body-condition-score.entity';
import { SignatureResponseDto } from './dto/signature-response.dto';
import {
  CLOUDINARY_ALLOWED_FORMATS,
  CLOUDINARY_MAX_FILE_SIZE_BYTES,
  CloudinaryCredentials,
  readCloudinaryCredentials,
  userImageFolder,
} from './cloudinary.config';

@Injectable()
export class ImageService {
  private readonly logger = new Logger(ImageService.name);
  private readonly credentials: CloudinaryCredentials;

  constructor(
    configService: ConfigService,
    @InjectRepository(BodyConditionScore)
    private readonly bcsRepository: Repository<BodyConditionScore>,
  ) {
    this.credentials = readCloudinaryCredentials(configService);
    cloudinary.config({
      cloud_name: this.credentials.cloudName,
      api_key: this.credentials.apiKey,
      api_secret: this.credentials.apiSecret,
      secure: true,
    });
  }

  async generateUploadSignature(
    userId: string,
    scoreId?: string,
    clientId?: string,
  ): Promise<SignatureResponseDto> {
    if (!scoreId && !clientId) {
      throw new BadRequestException('Indicá scoreId o clientId');
    }
    if (scoreId) {
      const bcs = await this.bcsRepository.findOne({
        where: { id: scoreId },
        relations: ['cow'],
      });
      // Foreign records are reported as missing to avoid enumeration.
      if (!bcs || bcs.cow.userId !== userId) {
        throw new NotFoundException('Análisis no encontrado');
      }
    }

    const timestamp = Math.round(Date.now() / 1000);
    const folder = userImageFolder(userId);
    const publicId = `analysis_${scoreId ?? clientId}`;
    // Every signed parameter must be sent verbatim in the upload request.
    const uploadParams = {
      allowed_formats: CLOUDINARY_ALLOWED_FORMATS.join(','),
      folder,
      overwrite: 'false',
      public_id: publicId,
      timestamp: String(timestamp),
    };
    const signature = cloudinary.utils.api_sign_request(
      uploadParams,
      this.credentials.apiSecret,
    );

    return {
      signature,
      timestamp,
      apiKey: this.credentials.apiKey,
      cloudName: this.credentials.cloudName,
      folder,
      publicId,
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.credentials.cloudName}/image/upload`,
      overwrite: false,
      allowedFormats: uploadParams.allowed_formats,
      maxFileSizeBytes: CLOUDINARY_MAX_FILE_SIZE_BYTES,
      uploadParams,
    };
  }

  /**
   * Best-effort removal of every image of a user. Failures are logged and
   * never propagated: the account deletion must not depend on Cloudinary.
   */
  async deleteUserImages(userId: string, publicIds: string[]): Promise<void> {
    const unique = [...new Set(publicIds.filter(Boolean))];
    for (let i = 0; i < unique.length; i += 100) {
      const batch = unique.slice(i, i + 100);
      try {
        await cloudinary.api.delete_resources(batch);
      } catch (error) {
        this.logger.warn(
          `Could not delete ${batch.length} Cloudinary images of user ${userId}: ${this.describe(error)}`,
        );
      }
    }
    try {
      await cloudinary.api.delete_resources_by_prefix(
        `${userImageFolder(userId)}/`,
      );
    } catch (error) {
      this.logger.warn(
        `Could not delete Cloudinary folder of user ${userId}: ${this.describe(error)}`,
      );
    }
  }

  private describe(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === 'object' && error !== null && 'error' in error) {
      return JSON.stringify((error as { error: unknown }).error);
    }
    return String(error);
  }
}
