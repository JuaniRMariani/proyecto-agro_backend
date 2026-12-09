import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import {
  ACCESS_COOKIE_NAME,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../auth.constants';

/** Sets and clears the httpOnly cookies of a web session. */
@Injectable()
export class SessionCookiesService {
  private readonly secure: boolean;

  constructor(configService: ConfigService) {
    // Secure cookies are dropped by browsers over plain http, which is what
    // local development uses.
    this.secure = configService.get<string>('NODE_ENV') === 'production';
  }

  set(response: Response, accessToken: string, refreshToken: string): void {
    response.cookie(ACCESS_COOKIE_NAME, accessToken, {
      ...this.base('/'),
      maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
    });
    response.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...this.base(REFRESH_COOKIE_PATH),
      maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
    });
  }

  clear(response: Response): void {
    response.clearCookie(ACCESS_COOKIE_NAME, this.base('/'));
    response.clearCookie(REFRESH_COOKIE_NAME, this.base(REFRESH_COOKIE_PATH));
  }

  private base(path: string): CookieOptions {
    return {
      httpOnly: true,
      secure: this.secure,
      sameSite: 'lax',
      path,
    };
  }
}
