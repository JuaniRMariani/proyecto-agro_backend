import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { WEB_EVENT_NAMES, type WebEventName } from '../metrics.constants';

export class TrackEventDto {
  @ApiProperty({ enum: WEB_EVENT_NAMES })
  @IsIn(WEB_EVENT_NAMES, { message: 'Evento desconocido' })
  name: WebEventName;

  @ApiProperty({ example: '/register' })
  @Matches(/^\/[\w\-/:]{0,79}$/, { message: 'Ruta inválida' })
  path: string;

  @ApiPropertyOptional({ example: 'hero_register' })
  @IsOptional()
  @Matches(/^[a-z0-9_]{1,40}$/, { message: 'Etiqueta inválida' })
  label?: string;

  @ApiPropertyOptional({ example: 'instagram.com' })
  @IsOptional()
  @Matches(/^[a-z0-9._-]{1,80}$/, { message: 'Origen inválido' })
  source?: string;
}
