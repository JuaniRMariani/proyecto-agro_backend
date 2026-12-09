/**
 * Environment of the e2e suite. The database MUST be a disposable local
 * Postgres: the suite drops and recreates its whole schema.
 */
export const DEFAULT_E2E_DATABASE_URL =
  'postgres://postgres:postgres@localhost:5432/odc_e2e';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function e2eDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_E2E_DATABASE_URL;
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to run e2e tests against non-local database host "${host}"`,
    );
  }
  return url;
}

export function applyE2eEnv(): void {
  Object.assign(process.env, {
    // `timestamp` (no tz) columns are read back in the process timezone.
    TZ: 'UTC',
    NODE_ENV: 'test',
    // Forced, never inherited from .env: that file may point to a real DB.
    DATABASE_URL: e2eDatabaseUrl(),
    DATABASE_SSL_DISABLED: 'true',
    DATABASE_SSL_INSECURE: 'false',
    JWT_SECRET: 'fake-e2e-jwt-secret-not-for-production',
    PASSWORD_RESET_SECRET: 'fake-e2e-password-reset-secret',
    CLOUDINARY_CLOUD_NAME: 'fake-cloud',
    CLOUDINARY_API_KEY: 'fake-api-key',
    CLOUDINARY_API_SECRET: 'fake-api-secret',
    SMTP_HOST: 'localhost',
    SMTP_PORT: '2525',
    SMTP_USER: 'fake-user',
    SMTP_PASSWORD: 'fake-smtp-password',
    CORS_ORIGINS: 'http://localhost:3000',
    SENTRY_DSN: '',
  });
}
