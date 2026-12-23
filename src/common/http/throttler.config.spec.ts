import { ThrottlerStorageService } from '@nestjs/throttler';
import type { ConfigService } from '@nestjs/config';
import {
  buildThrottlerOptions,
  buildThrottlerStorage,
} from './throttler.config';

const config = (values: Record<string, string>): ConfigService =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

describe('throttler config', () => {
  it('defaults to 100 requests per minute in memory', () => {
    const options = buildThrottlerOptions(config({}));
    expect(options).toMatchObject({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
    });
    expect((options as { storage: unknown }).storage).toBeInstanceOf(
      ThrottlerStorageService,
    );
  });

  it('answers in Spanish: people see this message', () => {
    expect(buildThrottlerOptions(config({}))).toMatchObject({
      errorMessage: expect.stringContaining('demasiados intentos') as string,
    });
  });

  it('reads limits from env', () => {
    expect(
      buildThrottlerOptions(
        config({ THROTTLE_TTL_MS: '1000', THROTTLE_LIMIT: '5' }),
      ),
    ).toMatchObject({ throttlers: [{ ttl: 1000, limit: 5 }] });
  });

  it('fails fast on invalid values or unknown storage', () => {
    expect(() =>
      buildThrottlerOptions(config({ THROTTLE_LIMIT: '0' })),
    ).toThrow();
    expect(() => buildThrottlerStorage('redis')).toThrow('Unsupported');
  });
});
