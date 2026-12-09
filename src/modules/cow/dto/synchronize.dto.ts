import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  MaxLength,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
  IsIn,
  IsEnum,
  Max,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { BCS_SCORE_VALUES } from '../bcs-score.constants';
import type { BcsScore } from '../bcs-score.constants';
import { ScoreSource } from '../score-source.enum';
import { IsCloudinaryImageUrl } from '../../../common/validation/cloudinary-image-url.validator';

export const SYNC_MAX_ITEMS = 500;
/** Largest value of the numeric(10,2) weight column. */
const MAX_WEIGHT = 99_999_999;
/** Largest instant a JS Date can represent. */
const MAX_EPOCH_MS = 8.64e15;

export class SyncCowDto {
  @ApiPropertyOptional({ example: '530' })
  @IsString({ message: 'Tag number must be a string' })
  @IsNotEmpty({ message: 'Tag number is required' })
  @MaxLength(50, { message: 'La caravana no puede superar los 50 caracteres' })
  tagNumber: string;

  @ApiPropertyOptional({ example: 'Holstein' })
  @IsOptional()
  @IsString({ message: 'Breed must be a string' })
  @MaxLength(100, { message: 'La raza no puede superar los 100 caracteres' })
  breed?: string;

  @ApiPropertyOptional({ example: 900 })
  @IsOptional()
  @IsNumber({}, { message: 'Weight must be a number' })
  @Min(0, { message: 'Weight cannot be negative' })
  @Max(MAX_WEIGHT, { message: 'Weight is too large' })
  weight?: number;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'UpdatedAt must be a number (epoch ms)' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  updatedAt?: number;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'CreatedAt must be a number (epoch ms)' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  createdAt?: number;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'SyncAt must be a number (epoch ms)' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  syncAt?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean({ message: 'Deleted must be a boolean' })
  deleted?: boolean;

  @ApiPropertyOptional({ example: 'Buenos Aires, Argentina' })
  @IsOptional()
  @IsString({ message: 'Location must be a string' })
  @MaxLength(200, {
    message: 'La ubicación no puede superar los 200 caracteres',
  })
  location?: string;
}

export class SyncBodyConditionScoreDto {
  @ApiPropertyOptional({ example: '73583dc2-e179-4931-b495-1f85c1382152' })
  @IsOptional()
  @IsUUID('4', { message: 'Id must be a valid UUID' })
  id?: string;

  @ApiPropertyOptional({ example: 'client-uuid-123' })
  @IsOptional()
  @IsUUID('4', { message: 'ClientId must be a valid UUID' })
  clientId?: string;

  @ApiPropertyOptional({ example: '530' })
  @IsString({ message: 'Cow tag number must be a string' })
  @IsNotEmpty({ message: 'Cow tag number is required' })
  @MaxLength(50, { message: 'La caravana no puede superar los 50 caracteres' })
  cowTagNumber: string;

  @ApiPropertyOptional({ enum: BCS_SCORE_VALUES, example: '3.0-3.7' })
  @IsOptional()
  @IsString({ message: 'Score must be a string' })
  @IsIn(BCS_SCORE_VALUES, { message: 'El score BCS no es válido' })
  score?: BcsScore;

  @ApiPropertyOptional({ enum: BCS_SCORE_VALUES, example: '3.0-3.7' })
  @IsOptional()
  @IsString({ message: 'ModelScore must be a string' })
  @IsIn(BCS_SCORE_VALUES, { message: 'El score BCS original no es válido' })
  modelScore?: BcsScore;

  @ApiPropertyOptional({ enum: ScoreSource })
  @IsOptional()
  @IsEnum(ScoreSource, { message: 'ScoreSource no es válido' })
  scoreSource?: ScoreSource;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'El motivo no puede superar los 300 caracteres' })
  overrideReason?: string | null;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'OverriddenAt must be epoch ms' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  overriddenAt?: number | null;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'AppliedReviewId must be a valid UUID' })
  appliedReviewId?: string | null;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'RecordedAt must be a number (epoch ms)' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  recordedAt?: number;

  @ApiPropertyOptional({ example: 'Observation' })
  @IsOptional()
  @IsString({ message: 'Observation must be a string' })
  @MaxLength(1000, {
    message: 'La observación no puede superar los 1000 caracteres',
  })
  observation?: string;

  @ApiPropertyOptional({ example: 'Buenos Aires, Argentina' })
  @IsOptional()
  @IsString({ message: 'Location must be a string' })
  @MaxLength(200, {
    message: 'La ubicación no puede superar los 200 caracteres',
  })
  location?: string | null;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'UpdatedAt must be a number (epoch ms)' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  updatedAt?: number;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'CreatedAt must be a number (epoch ms)' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  createdAt?: number;

  @ApiPropertyOptional({ example: 1769017035502 })
  @IsOptional()
  @IsNumber({}, { message: 'SyncAt must be a number (epoch ms)' })
  @Min(0)
  @Max(MAX_EPOCH_MS)
  syncAt?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean({ message: 'Deleted must be a boolean' })
  deleted?: boolean;

  @ApiPropertyOptional({
    example: 'https://res.cloudinary.com/.../image/upload/...jpg',
    description: 'URL of the image in Cloudinary',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? null : value,
  )
  @IsOptional()
  @IsString({ message: 'ImageUrl must be a string' })
  @MaxLength(500, { message: 'La URL de imagen es demasiado larga' })
  @IsCloudinaryImageUrl()
  imageUrl?: string | null;

  @ApiPropertyOptional({
    example: 'analysis_73583dc2-e179-4931-b495-1f85c1382152',
    description: 'Public ID of the image in Cloudinary',
  })
  @IsOptional()
  @IsString({ message: 'ImagePublicId must be a string' })
  @MaxLength(255, { message: 'El identificador de imagen es demasiado largo' })
  imagePublicId?: string | null;
}

export class SynchronizeDto {
  @ApiPropertyOptional({ type: SyncCowDto, isArray: true })
  @IsOptional()
  @IsArray({ message: 'Cows must be an array' })
  @ArrayMaxSize(SYNC_MAX_ITEMS, {
    message: `No se pueden sincronizar más de ${SYNC_MAX_ITEMS} vacas por lote`,
  })
  @ValidateNested({ each: true })
  @Type(() => SyncCowDto)
  cows?: SyncCowDto[];

  @ApiPropertyOptional({ type: SyncBodyConditionScoreDto, isArray: true })
  @IsOptional()
  @IsArray({ message: 'Scores must be an array' })
  @ArrayMaxSize(SYNC_MAX_ITEMS, {
    message: `No se pueden sincronizar más de ${SYNC_MAX_ITEMS} análisis por lote`,
  })
  @ValidateNested({ each: true })
  @Type(() => SyncBodyConditionScoreDto)
  scores?: SyncBodyConditionScoreDto[];
}
