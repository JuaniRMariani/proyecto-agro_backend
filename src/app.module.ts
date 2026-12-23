import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserModule } from './modules/user/user.module';
import { HealthModule } from './health/health.module';
import { CowModule } from './modules/cow/cow.module';
import { ImageModule } from './modules/image/image.module';
import { ProfessionalAccessModule } from './modules/professional-access/professional-access.module';
import { ProfessionalReviewModule } from './modules/professional-reviews/professional-review.module';
import { EarlyAccessModule } from './modules/early-access/early-access.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { buildDatabaseSslOptions } from './database/ssl.config';
import { ScheduleModule } from '@nestjs/schedule';
import { CookieCsrfGuard } from './common/auth/cookie-csrf.guard';
import { buildThrottlerOptions } from './common/http/throttler.config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildThrottlerOptions,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const url = configService.get<string>('DATABASE_URL');
        return {
          type: 'postgres',
          url,
          autoLoadEntities: true,
          synchronize: false,
          ssl: buildDatabaseSslOptions({
            DATABASE_URL: url,
            DATABASE_CA: configService.get<string>('DATABASE_CA'),
            DATABASE_SSL_INSECURE: configService.get<string>(
              'DATABASE_SSL_INSECURE',
            ),
            DATABASE_SSL_DISABLED: configService.get<string>(
              'DATABASE_SSL_DISABLED',
            ),
          }),
        };
      },
    }),

    HealthModule,
    UserModule,
    AuthModule,
    CowModule,
    ImageModule,
    ProfessionalAccessModule,
    ProfessionalReviewModule,
    MetricsModule,
    EarlyAccessModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CookieCsrfGuard,
    },
  ],
})
export class AppModule {}
