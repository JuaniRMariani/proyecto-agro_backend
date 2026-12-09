import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  AccountRole,
  PROFESSIONAL_ACCOUNT_ROLES,
} from '../../account-role.enum';
import { trimStringTransform } from '../../../../common/transforms/normalize-string.transform';

export class RequestProfessionalVerificationDto {
  @ApiProperty({
    enum: PROFESSIONAL_ACCOUNT_ROLES,
    example: AccountRole.VETERINARIAN,
  })
  @IsIn(PROFESSIONAL_ACCOUNT_ROLES, {
    message: 'El rol solicitado debe ser veterinarian o professional',
  })
  role: (typeof PROFESSIONAL_ACCOUNT_ROLES)[number];

  @ApiProperty({ example: 'MP-12345', maxLength: 50 })
  @Transform(trimStringTransform)
  @IsString({ message: 'La matrícula debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'La matrícula es obligatoria' })
  @MaxLength(50, { message: 'La matrícula no puede superar los 50 caracteres' })
  licenseNumber: string;

  @ApiPropertyOptional({ example: 'Colegio de Veterinarios de Córdoba' })
  @IsOptional()
  @Transform(trimStringTransform)
  @IsString({ message: 'Las notas deben ser una cadena de texto' })
  @MaxLength(500, { message: 'Las notas no pueden superar los 500 caracteres' })
  notes?: string;
}
