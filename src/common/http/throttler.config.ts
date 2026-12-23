import type { ConfigService } from '@nestjs/config';
import {
  ThrottlerStorageService,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';

export const DEFAULT_THROTTLE_TTL_MS = 60_000;
export const DEFAULT_THROTTLE_LIMIT = 100;

/**
 * Storage backing the rate limiter. Only in-memory is implemented: it is
 * per-instance, so on Vercel/multiple replicas limits are approximate.
 * Follow-up: add an `upstash` driver (Redis) behind THROTTLER_STORAGE.
 */
export function buildThrottlerStorage(
  driver: string | undefined,
): ThrottlerStorage {
  switch (driver ?? 'memory') {
    case 'memory':
      return new ThrottlerStorageService();
    default:
      throw new Error(`Unsupported THROTTLER_STORAGE "${driver}"`);
  }
}

function positiveInt(
  raw: string | undefined,
  fallback: number,
  name: string,
): number {
  if (raw === undefined || raw === '') return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

export function buildThrottlerOptions(
  configService: ConfigService,
): ThrottlerModuleOptions {
  return {
    // Shown to people as is by the website and the app.
    errorMessage:
      'Hiciste demasiados intentos. Esperá unos minutos y probá de nuevo.',
    // e2e suites hit the strict auth limits dozens of times per minute.
    skipIf: () => configService.get<string>('NODE_ENV') === 'test',
    throttlers: [
      {
        name: 'default',
        ttl: positiveInt(
          configService.get<string>('THROTTLE_TTL_MS'),
          DEFAULT_THROTTLE_TTL_MS,
          'THROTTLE_TTL_MS',
        ),
        limit: positiveInt(
          configService.get<string>('THROTTLE_LIMIT'),
          DEFAULT_THROTTLE_LIMIT,
          'THROTTLE_LIMIT',
        ),
      },
    ],
    storage: buildThrottlerStorage(
      configService.get<string>('THROTTLER_STORAGE'),
    ),
  };
}
