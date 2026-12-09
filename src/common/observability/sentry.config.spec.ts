import type { ErrorEvent } from '@sentry/nestjs';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  buildSentryOptions,
  resolveRelease,
  resolveTracesSampleRate,
  scrubSentryEvent,
} from './sentry.config';

describe('buildSentryOptions', () => {
  it('is disabled without a DSN', () => {
    expect(buildSentryOptions({})).toBeNull();
    expect(buildSentryOptions({ SENTRY_DSN: '  ' })).toBeNull();
  });

  it('defaults to production, no tracing and no default PII', () => {
    const options = buildSentryOptions({
      SENTRY_DSN: 'https://fake-key@o0.ingest.sentry.io/0',
    });
    expect(options).toMatchObject({
      environment: 'production',
      tracesSampleRate: 1.0,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
    });
  });

  it('honours SENTRY_ENVIRONMENT', () => {
    expect(
      buildSentryOptions({
        SENTRY_DSN: 'https://fake-key@o0.ingest.sentry.io/0',
        SENTRY_ENVIRONMENT: 'staging',
      })?.environment,
    ).toBe('staging');
  });
});

describe('tracing and release', () => {
  it('defaults to 0.1 in production and 1.0 elsewhere', () => {
    expect(resolveTracesSampleRate({ NODE_ENV: 'production' })).toBe(0.1);
    expect(resolveTracesSampleRate({ NODE_ENV: 'development' })).toBe(1);
  });

  it('honours a valid SENTRY_TRACES_SAMPLE_RATE and ignores invalid ones', () => {
    expect(
      resolveTracesSampleRate({
        NODE_ENV: 'production',
        SENTRY_TRACES_SAMPLE_RATE: '0.5',
      }),
    ).toBe(0.5);
    expect(
      resolveTracesSampleRate({
        NODE_ENV: 'production',
        SENTRY_TRACES_SAMPLE_RATE: '7',
      }),
    ).toBe(0.1);
  });

  it('reads the release from env, then from REVISION, else undefined', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rev-'));
    const file = join(dir, 'REVISION');
    expect(resolveRelease({}, file)).toBeUndefined();
    writeFileSync(file, 'abc123\n');
    expect(resolveRelease({}, file)).toBe('abc123');
    expect(resolveRelease({ SENTRY_RELEASE: 'v1' }, file)).toBe('v1');
  });
});

describe('scrubSentryEvent', () => {
  it('drops credentials, cookies, bodies and users', () => {
    const event = {
      type: undefined,
      user: { email: 'a@example.com' },
      request: {
        headers: {
          Authorization: 'Bearer fake',
          Cookie: 'odc_at=fake',
          'User-Agent': 'jest',
        },
        cookies: { odc_at: 'fake' },
        data: { password: 'fake' },
        query_string: 'email=a@example.com',
      },
    } as unknown as ErrorEvent;

    const scrubbed = scrubSentryEvent(event);

    expect(scrubbed.request).toEqual({ headers: { 'User-Agent': 'jest' } });
    expect(scrubbed.user).toBeUndefined();
  });
});
