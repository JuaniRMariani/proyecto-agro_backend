import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Cow } from './cow.entity';
import { BodyConditionScore } from './body-condition-score.entity';
import { CowOwnershipHistory } from './cow-ownership-history.entity';
import { CowController } from './cow.controller';
import { CowService } from './cow.service';
import { CowTransferService } from './cow-transfer.service';
import { CowTransferRequest } from './cow-transfer-request.entity';
import { CowTypeOrmRepository } from './infra/cow.typeorm.repository';
import { ImageModule } from '../image/image.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Cow,
      BodyConditionScore,
      CowOwnershipHistory,
      CowTransferRequest,
    ]),
    ImageModule,
  ],
  controllers: [CowController],
  providers: [
    CowService,
    CowTransferService,
    {
      provide: 'ICowRepository',
      useClass: CowTypeOrmRepository,
    },
  ],
  exports: [CowService],
})
export class CowModule {}
