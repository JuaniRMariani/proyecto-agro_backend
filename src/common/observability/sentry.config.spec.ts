import type { ErrorEvent } from '@sentry/nestjs';
import { buildSentryOptions, scrubSentryEvent } from './sentry.config';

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
      tracesSampleRate: 0,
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
