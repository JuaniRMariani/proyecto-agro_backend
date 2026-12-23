import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminGuard } from '../metrics/admin.guard';
import { EarlyAccessRequest } from './early-access-request.entity';
import { EarlyAccessController } from './early-access.controller';
import { EarlyAccessService } from './early-access.service';

@Module({
  imports: [TypeOrmModule.forFeature([EarlyAccessRequest])],
  controllers: [EarlyAccessController],
  providers: [EarlyAccessService, AdminGuard],
})
export class EarlyAccessModule {}
