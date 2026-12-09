import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** Body of refresh/logout in the Android (body-based) mode. */
export class RefreshTokenBodyDto {
  @ApiPropertyOptional({ example: 'opaque-refresh-token' })
  @IsOptional()
  @IsString({ message: 'El refreshToken debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El refreshToken no puede estar vacío' })
  @MaxLength(200, { message: 'El refreshToken es demasiado largo' })
  refreshToken?: string;
}

export class MobileTokensResponseDto {
  @ApiPropertyOptional({ example: 'jwt.token.here' })
  accessToken: string;

  @ApiPropertyOptional({ example: 'opaque-refresh-token' })
  refreshToken: string;

  constructor(partial: Partial<MobileTokensResponseDto>) {
    Object.assign(this, partial);
  }
}
