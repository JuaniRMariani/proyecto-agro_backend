import { readFileSync } from 'fs';
import type { TlsOptions } from 'tls';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export interface DatabaseSslEnv {
  DATABASE_URL?: string;
  DATABASE_CA?: string;
  DATABASE_SSL_INSECURE?: string;
  DATABASE_SSL_DISABLED?: string;
  [key: string]: string | undefined;
}

function hostOf(databaseUrl: string | undefined): string | null {
  if (!databaseUrl) return null;
  try {
    return new URL(databaseUrl).hostname;
  } catch {
    return null;
  }
}

function assertLocalDatabase(env: DatabaseSslEnv, flag: string): void {
  const host = hostOf(env.DATABASE_URL);
  if (!host || !LOCAL_HOSTS.has(host)) {
    throw new Error(`${flag} is only allowed for a localhost DATABASE_URL`);
  }
}

/**
 * TLS options for Postgres. Certificates are always verified (Neon serves
 * publicly trusted certificates); DATABASE_CA adds a custom CA bundle.
 * Verification can only be disabled with DATABASE_SSL_INSECURE=true and only
 * for a database on localhost. TLS can be turned off entirely
 * (DATABASE_SSL_DISABLED=true) under the same localhost-only restriction, for
 * a throwaway Postgres in Docker/CI that does not serve TLS.
 */
export function buildDatabaseSslOptions(
  env: DatabaseSslEnv,
  readFile: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): TlsOptions | false {
  if (env.DATABASE_SSL_DISABLED === 'true') {
    assertLocalDatabase(env, 'DATABASE_SSL_DISABLED=true');
    return false;
  }
  if (env.DATABASE_SSL_INSECURE === 'true') {
    assertLocalDatabase(env, 'DATABASE_SSL_INSECURE=true');
    return { rejectUnauthorized: false };
  }
  const options: TlsOptions = { rejectUnauthorized: true };
  if (env.DATABASE_CA) {
    options.ca = readFile(env.DATABASE_CA);
  }
  return options;
}
