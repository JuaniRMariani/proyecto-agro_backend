import {
  IsEmail,
  IsString,
  MinLength,
  IsOptional,
  MaxLength,
  IsNotEmpty,
  IsEnum,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountRole } from '../account-role.enum';
import { Transform } from 'class-transformer';
import { MaxBcryptPasswordBytes } from '../../../common/validation/password-byte-length.validator';
import {
  normalizeEmailTransform,
  trimStringTransform,
} from '../../../common/transforms/normalize-string.transform';

export class CreateUserDto {
  @ApiProperty({ example: 'user@example.com' })
  @Transform(normalizeEmailTransform)
  @IsEmail({}, { message: 'El correo electrónico no es válido' })
  @IsNotEmpty({ message: 'El correo electrónico es obligatorio' })
  email: string;

  @ApiProperty({ example: 'Juan Perez' })
  @Transform(trimStringTransform)
  @IsString({ message: 'El nombre completo debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El nombre completo es obligatorio' })
  @MaxLength(100, {
    message: 'El nombre completo no puede exceder los 100 caracteres',
  })
  fullName: string;

  @ApiPropertyOptional({
    enum: [AccountRole.PRODUCER],
    default: AccountRole.PRODUCER,
    example: AccountRole.PRODUCER,
    description:
      'Solo se acepta producer. Los roles profesionales requieren verificación manual (POST /user/me/professional-verification).',
  })
  @IsOptional()
  @IsEnum(AccountRole, { message: 'El rol de cuenta no es válido' })
  role?: AccountRole;

  @ApiProperty({ example: 'StrongPass123' })
  @IsString({ message: 'La contraseña debe ser una cadena de texto' })
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  @MaxBcryptPasswordBytes()
  password: string;

  @ApiProperty({ example: 'StrongPass123' })
  @IsString({
    message: 'La confirmación de la contraseña debe ser una cadena de texto',
  })
  @MinLength(6, {
    message:
      'La confirmación de la contraseña debe tener al menos 6 caracteres',
  })
  @IsNotEmpty({ message: 'La confirmación de la contraseña es obligatoria' })
  @MaxBcryptPasswordBytes()
  passwordConfirmation?: string;
}
