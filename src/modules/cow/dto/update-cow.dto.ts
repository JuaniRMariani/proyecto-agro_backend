import {
  IsString,
  IsOptional,
  IsNumber,
  IsPositive,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateCowDto {
  @ApiPropertyOptional({ example: '530' })
  @IsOptional()
  @IsString({ message: 'Tag number must be a string' })
  @MaxLength(50, { message: 'Tag number cannot exceed 50 characters' })
  tagNumber?: string;

  @ApiPropertyOptional({ example: 'Holstein' })
  @IsOptional()
  @IsString({ message: 'Breed must be a string' })
  @MaxLength(100, { message: 'Breed cannot exceed 100 characters' })
  breed?: string;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 900,
    description: 'null clears the recorded weight; omitted keeps it',
  })
  @IsOptional()
  @IsNumber({}, { message: 'Weight must be a number' })
  @IsPositive({ message: 'Weight must be a positive number' })
  weight?: number | null;

  @ApiPropertyOptional({ example: 'Buenos Aires, Argentina' })
  @IsOptional()
  @IsString({ message: 'Location must be a string' })
  @MaxLength(200, {
    message: 'La ubicación no puede superar los 200 caracteres',
  })
  location?: string;
}
