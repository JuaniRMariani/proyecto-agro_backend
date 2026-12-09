import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthenticatedUser } from '../../../common/auth/authenticated-request.interface';
import type { AccountRole } from '../../user/account-role.enum';
import { ConfigService } from '@nestjs/config';
import { UserService } from '../../user/user.service';
import type { Request } from 'express';
import { ACCESS_COOKIE_NAME } from '../auth.constants';
import { readCookie } from '../session/cookies';

/** Web sessions carry the access token in an httpOnly cookie. */
function accessTokenFromCookie(request: Request): string | null {
  return readCookie(request?.headers?.cookie, ACCESS_COOKIE_NAME);
}

interface JwtPayload {
  sub: string;
  email?: string;
  username?: string;
  role?: AccountRole;
  version?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly userService: UserService,
  ) {
    const secret = configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error('JWT_SECRET is required');
    }
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        accessTokenFromCookie,
      ]),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const authState = await this.userService.getAuthState(payload.sub);
    if (!authState || authState.tokenVersion !== (payload.version ?? 0)) {
      throw new UnauthorizedException('Token revocado');
    }
    // Role and email come from the database so that a manual professional
    // approval takes effect without re-issuing tokens.
    return {
      userId: payload.sub,
      email: authState.email,
      role: authState.role,
    };
  }
}
