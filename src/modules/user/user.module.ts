import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { UserTypeOrmRepository } from './infra/user.typeorm.repository';
import { ProfessionalVerificationRequest } from './professional-verification/professional-verification-request.entity';
import { AccountDeletionService } from './account-deletion/account-deletion.service';
import { UserDataExportService } from './data-export/user-data-export.service';
import { ImageModule } from '../image/image.module';
import { ProfessionalVerificationService } from './professional-verification/professional-verification.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, ProfessionalVerificationRequest]),
    ImageModule,
  ],
  controllers: [UserController],
  providers: [
    UserService,
    ProfessionalVerificationService,
    AccountDeletionService,
    UserDataExportService,
    {
      provide: 'IUserRepository',
      useClass: UserTypeOrmRepository,
    },
  ],
  exports: [UserService],
})
export class UserModule {}
