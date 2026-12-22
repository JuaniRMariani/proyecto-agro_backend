import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { METRICS_PERIODS, type MetricsPeriod } from '../metrics.constants';

export class MetricsQueryDto {
  @ApiPropertyOptional({ enum: METRICS_PERIODS, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsIn(METRICS_PERIODS, { message: 'El período debe ser 7, 30 o 90 días' })
  days: MetricsPeriod = 30;
}
