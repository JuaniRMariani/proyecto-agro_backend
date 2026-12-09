/** Lifetime of the access JWT, also used as the `odc_at` cookie max-age. */
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

/** Lifetime of the opaque refresh token (`odc_rt` cookie). */
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export const ACCESS_COOKIE_NAME = 'odc_at';
export const REFRESH_COOKIE_NAME = 'odc_rt';

/** The refresh cookie is only ever sent to the auth endpoints. */
export const REFRESH_COOKIE_PATH = '/api/auth';

/** Header the web client sends to opt into cookie sessions on login. */
export const CLIENT_HEADER = 'x-client';
export const WEB_CLIENT = 'web';

/** Required on state-changing requests authenticated only by cookies. */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'XMLHttpRequest';

/** A just-rotated refresh token may be replayed within this window (two tabs). */
export const REFRESH_REUSE_GRACE_MS = 30_000;
