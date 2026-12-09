import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * A worst-case 500 cows + 500 scores sync (max-length fields, multi-byte
 * UTF-8) is ~2.9 MB (see body-limit.spec.ts); 5 MB leaves ~1.7x headroom
 * over the payload, versus Express' default of 100 KB.
 */
export const REQUEST_BODY_LIMIT = '5mb';

export function configureBodyParsers(app: NestExpressApplication): void {
  app.useBodyParser('json', { limit: REQUEST_BODY_LIMIT });
  app.useBodyParser('urlencoded', {
    limit: REQUEST_BODY_LIMIT,
    extended: true,
  });
}

export const DEFAULT_CORS_ORIGINS = ['http://localhost:3000'];

export function parseCorsOrigins(raw: string | undefined): string[] {
  const origins = (raw ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : DEFAULT_CORS_ORIGINS;
}

export function buildCorsOptions(allowedOrigins: string[]): CorsOptions {
  const allowlist = new Set(allowedOrigins);
  return {
    // Requests without Origin (Android app, curl, server-to-server) are not
    // subject to CORS and must keep working.
    origin: (origin, callback) => {
      callback(null, !origin || allowlist.has(origin));
    },
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Client',
      'X-Requested-With',
    ],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  };
}

export function isSwaggerEnabled(env: {
  NODE_ENV?: string;
  SWAGGER_ENABLED?: string;
}): boolean {
  return env.NODE_ENV !== 'production' || env.SWAGGER_ENABLED === 'true';
}
