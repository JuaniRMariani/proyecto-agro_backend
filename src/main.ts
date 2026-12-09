import './instrument';
import { NestFactory, Reflector } from '@nestjs/core';
import { AppModule } from './app.module';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import {
  buildCorsOptions,
  configureBodyParsers,
  isSwaggerEnabled,
  parseCorsOrigins,
} from './common/http/security.config';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  const configService = app.get(ConfigService);
  const trustProxyHops = Number.parseInt(
    configService.get<string>('TRUST_PROXY_HOPS') ?? '0',
    10,
  );
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer');
  }
  app.set('trust proxy', trustProxyHops);
  configureBodyParsers(app);
  app.setGlobalPrefix('api');
  const swaggerEnabled = isSwaggerEnabled({
    NODE_ENV: configService.get<string>('NODE_ENV'),
    SWAGGER_ENABLED: configService.get<string>('SWAGGER_ENABLED'),
  });
  // Swagger UI loads its assets from unpkg, which the default CSP would block.
  app.use(
    helmet({ contentSecurityPolicy: swaggerEnabled ? false : undefined }),
  );
  app.enableCors(
    buildCorsOptions(
      parseCorsOrigins(configService.get<string>('CORS_ORIGINS')),
    ),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      stopAtFirstError: true,
      exceptionFactory: (errors) => {
        const messages = errors.map((error) => {
          return Object.values(error.constraints || {}).join(', ');
        });
        return new BadRequestException(messages.join('; '));
      },
    }),
  );
  app.useGlobalInterceptors(new TransformInterceptor(new Reflector()));
  app.useGlobalFilters(new HttpExceptionFilter());
  if (swaggerEnabled) {
    setupSwagger(app);
  }
  await app.listen(process.env.PORT ?? 3000);
}

function setupSwagger(app: NestExpressApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Ojo de Campo API')
    .setDescription(
      'API endpoints for user auth, cow management, and synchronization.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    customSiteTitle: 'Ojo de Campo API Docs',
    customfavIcon: 'https://unpkg.com/swagger-ui-dist/favicon-16x16.png',
    customJs: [
      'https://unpkg.com/swagger-ui-dist/swagger-ui-bundle.js',
      'https://unpkg.com/swagger-ui-dist/swagger-ui-standalone-preset.js',
    ],
    customCssUrl: 'https://unpkg.com/swagger-ui-dist/swagger-ui.css',
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}

void bootstrap();
