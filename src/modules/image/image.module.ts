import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ImageController } from './image.controller';
import { ImageService } from './image.service';
import { BodyConditionScore } from '../cow/body-condition-score.entity';
import { CloudinaryImagePolicy } from './cloudinary-image.policy';

@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([BodyConditionScore])],
  controllers: [ImageController],
  providers: [ImageService, CloudinaryImagePolicy],
  exports: [ImageService, CloudinaryImagePolicy],
})
export class ImageModule {}
