import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class GoogleLoginDto {
  @ApiProperty({
    description:
      'Google ID token (JWT) from Google Identity Services (web) or Credential Manager (Android).',
    example: 'eyJhbGciOiJSUzI1NiIs...',
  })
  @MaxLength(4096, { message: 'El token de Google es demasiado largo' })
  @IsString({ message: 'El token de Google debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El token de Google es obligatorio' })
  idToken: string;
}
