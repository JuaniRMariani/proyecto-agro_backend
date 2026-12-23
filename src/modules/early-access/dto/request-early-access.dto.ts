import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class RequestEarlyAccessDto {
  @ApiProperty({ example: 'juan@example.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'El email no es válido' })
  @MaxLength(254, { message: 'El email es demasiado largo' })
  email: string;

  @ApiProperty({ description: 'Quiere probar la app antes del lanzamiento.' })
  @IsBoolean({ message: 'Indicá si querés probar la app' })
  wantsToTest: boolean;

  @ApiPropertyOptional({ description: 'Honeypot: las personas no lo ven.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}
