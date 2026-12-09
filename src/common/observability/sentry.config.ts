import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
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

export function resolveTracesSampleRate(env: NodeJS.ProcessEnv): number {
  const raw = env.SENTRY_TRACES_SAMPLE_RATE?.trim();
  if (raw) {
    const rate = Number(raw);
    if (Number.isFinite(rate) && rate >= 0 && rate <= 1) return rate;
  }
  return env.NODE_ENV === 'production' ? 0.1 : 1.0;
}

/** SENTRY_RELEASE, else the REVISION file at the app root, else undefined. */
export function resolveRelease(
  env: NodeJS.ProcessEnv,
  revisionPath: string = join(process.cwd(), 'REVISION'),
): string | undefined {
  const fromEnv = env.SENTRY_RELEASE?.trim();
  if (fromEnv) return fromEnv;
  if (!existsSync(revisionPath)) return undefined;
  return readFileSync(revisionPath, 'utf8').trim() || undefined;
}

/** Sentry stays disabled (null) unless SENTRY_DSN is set. */
export function buildSentryOptions(env: NodeJS.ProcessEnv): NodeOptions | null {
  const dsn = env.SENTRY_DSN?.trim();
  if (!dsn) return null;
  return {
    dsn,
    environment: env.SENTRY_ENVIRONMENT?.trim() || 'production',
    release: resolveRelease(env),
    tracesSampleRate: resolveTracesSampleRate(env),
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
