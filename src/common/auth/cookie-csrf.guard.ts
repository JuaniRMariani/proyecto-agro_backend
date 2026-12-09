import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  ACCESS_COOKIE_NAME,
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  REFRESH_COOKIE_NAME,
} from '../../modules/auth/auth.constants';
import { readCookie } from '../../modules/auth/session/cookies';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const SKIP_COOKIE_CSRF_KEY = 'skipCookieCsrf';

/** For public endpoints that never authenticate through cookies. */
export const SkipCookieCsrf = () => SetMetadata(SKIP_COOKIE_CSRF_KEY, true);

/**
 * Simple CSRF defense on top of SameSite=Lax: a request that is authenticated
 * only by cookies (no Bearer token) and changes state must carry
 * `X-Requested-With: XMLHttpRequest`. Cross-site forms cannot set it and
 * cross-origin fetches need a CORS preflight the allowlist rejects.
 */
@Injectable()
export class CookieCsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
    if (
      this.reflector.getAllAndOverride<boolean>(SKIP_COOKIE_CSRF_KEY, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      return true;
    }
    if (/^Bearer\s+\S+/i.test(request.headers.authorization ?? '')) {
      return true;
    }
    const cookieHeader = request.headers.cookie;
    const usesCookies =
      readCookie(cookieHeader, ACCESS_COOKIE_NAME) !== null ||
      readCookie(cookieHeader, REFRESH_COOKIE_NAME) !== null;
    if (!usesCookies) return true;
    if (request.headers[CSRF_HEADER] === CSRF_HEADER_VALUE) return true;
    throw new ForbiddenException(
      'Falta el encabezado X-Requested-With: XMLHttpRequest',
    );
  }
}
