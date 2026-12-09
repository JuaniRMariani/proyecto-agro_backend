import type { ErrorEvent, NodeOptions } from '@sentry/nestjs';

const REDACTED_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-csrf-token',
]);

/**
 * Removes everything that could carry credentials or personal data from an
 * event: auth/cookie headers, cookies, request bodies and query strings.
 */
export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  const request = event.request;
  if (request) {
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers).filter(
          ([name]) => !REDACTED_HEADERS.has(name.toLowerCase()),
        ),
      );
    }
    delete request.cookies;
    delete request.data;
    delete request.query_string;
  }
  delete event.user;
  return event;
}

/** Sentry stays disabled (null) unless SENTRY_DSN is set. */
export function buildSentryOptions(env: NodeJS.ProcessEnv): NodeOptions | null {
  const dsn = env.SENTRY_DSN?.trim();
  if (!dsn) return null;
  return {
    dsn,
    environment: env.SENTRY_ENVIRONMENT?.trim() || 'production',
    tracesSampleRate: 0,
    // @sentry/nestjs 11 replaced `sendDefaultPii` with `dataCollection`.
    // Everything that can carry personal data is switched off (the
    // equivalent of sendDefaultPii: false, and stricter).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    beforeSend: scrubSentryEvent,
  };
}
