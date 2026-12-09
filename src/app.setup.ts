import { Reflector } from '@nestjs/core';
import {
  BadRequestException,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import {
  buildCorsOptions,
  configureBodyParsers,
  isSwaggerEnabled,
  parseCorsOrigins,
} from './common/http/security.config';

function collectMessages(errors: ValidationError[]): string[] {
  return errors.flatMap((error) => [
    ...Object.values(error.constraints ?? {}),
    ...collectMessages(error.children ?? []),
  ]);
}

/**
 * Everything between creating the Nest app and listening: shared by main.ts
 * and the e2e tests so they exercise the production HTTP stack.
 */
export function configureApp(app: NestExpressApplication): void {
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
      exceptionFactory: (errors) =>
        new BadRequestException(collectMessages(errors).join('; ')),
    }),
  );
  app.useGlobalInterceptors(new TransformInterceptor(new Reflector()));
  app.useGlobalFilters(new HttpExceptionFilter());
  if (swaggerEnabled) {
    setupSwagger(app);
  }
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
