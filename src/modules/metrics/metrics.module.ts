import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminGuard } from './admin.guard';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { WebEvent } from './web-event.entity';

@Module({
  imports: [TypeOrmModule.forFeature([WebEvent])],
  controllers: [MetricsController],
  providers: [MetricsService, AdminGuard],
})
export class MetricsModule {}
