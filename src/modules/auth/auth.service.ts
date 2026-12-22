import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from '../user/dto/create-user.dto';
import { UserResponseDto } from '../user/dto/user-response.dto';
import { User } from '../user/user.entity';
import { UserService } from '../user/user.service';
import { AccountRole } from '../user/account-role.enum';
import { authMapperToResponseDto } from './auth.mapper';
import { AuthResponseDto } from './dto/auth-response.dto';
import { LoginUserDto } from './dto/login-user.dto';
import {
  IssuedRefreshToken,
  RefreshTokenService,
} from './session/refresh-token.service';
import type { SessionClient } from './auth.constants';
import type { GoogleIdentity } from './google/google-id-token.verifier';
import { assertBcryptPasswordLength } from '../../common/validation/password-byte-length.validator';

/** bcrypt hash (cost 10) of a random throwaway value; matches no password. */
const DUMMY_PASSWORD_HASH =
  '$2b$10$65kWR2LyLNrTKaq8hP.LWO1BrqFFXhaLkEY3pGtzi8KIFbPweNgD6';

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly refreshTokenService: RefreshTokenService,
  ) {}

  async login(userCredentials: LoginUserDto): Promise<AuthResponseDto> {
    const user = await this.validateUser(
      userCredentials.email.trim().toLowerCase(),
      userCredentials.password,
    );
    if (!user) {
      throw new UnauthorizedException('Email o contraseña incorrectos');
    }
    const accessToken = this.getAccessToken(user, user.tokenVersion);
    const mappedAuthResponse = authMapperToResponseDto(user, accessToken);
    if (!mappedAuthResponse) {
      throw new ConflictException(
        'Error al mapear la respuesta de autenticación',
      );
    }
    return this.withAdminFlag(mappedAuthResponse);
  }

  async register(userData: CreateUserDto): Promise<AuthResponseDto> {
    if (userData.role !== undefined && userData.role !== AccountRole.PRODUCER) {
      throw new BadRequestException(
        'No podés registrarte con un rol profesional. Creá tu cuenta como productor y pedí la verificación profesional desde tu perfil.',
      );
    }
    assertBcryptPasswordLength(userData.password);
    if (userData.password !== userData.passwordConfirmation) {
      throw new BadRequestException('Las contraseñas no coinciden');
    }
    const newUser = await this.userService.createUser(userData);
    const tokenVersion =
      (await this.userService.getUserTokenVersion(newUser.id)) ?? 0;
    const accessToken = this.getAccessToken(newUser, tokenVersion);
    return new AuthResponseDto({ accessToken, user: newUser });
  }

  /**
   * Signs in with a verified Google identity: the account linked to that
   * Google id, else the account with the same (Google-verified) email, which
   * gets linked, else a new producer account without password.
   */
  async loginWithGoogle(identity: GoogleIdentity): Promise<AuthResponseDto> {
    let user = await this.userService.getUserByGoogleSub(identity.sub);
    if (!user) {
      const existing = await this.userService.getUserByEmail(identity.email);
      if (existing) {
        const linked = await this.userService.linkGoogleAccount(
          existing.id,
          identity.sub,
        );
        if (!linked) {
          throw new ConflictException(
            'Esta cuenta ya está vinculada a otra cuenta de Google',
          );
        }
        user = existing;
      } else {
        user = await this.userService.createGoogleUser({
          email: identity.email,
          fullName: identity.fullName,
          googleSub: identity.sub,
        });
      }
    }
    const tokenVersion =
      (await this.userService.getUserTokenVersion(user.id)) ?? 0;
    const accessToken = this.getAccessToken(user, tokenVersion);
    return this.withAdminFlag(new AuthResponseDto({ accessToken, user }));
  }

  private async withAdminFlag(
    response: AuthResponseDto,
  ): Promise<AuthResponseDto> {
    const flag = await this.userService.getAdminFlag(response.user.id);
    return new AuthResponseDto({
      ...response,
      user: { ...response.user, ...flag },
    });
  }

  /** Starts the refresh-token family of a cookie (web) session. */
  async startWebSession(
    userId: string,
    client: SessionClient = 'web',
  ): Promise<IssuedRefreshToken> {
    const tokenVersion =
      (await this.userService.getUserTokenVersion(userId)) ?? 0;
    return this.refreshTokenService.issue(userId, tokenVersion, client);
  }

  /** Rotates the refresh token and returns a fresh access token with it. */
  async refreshWebSession(
    presentedToken: string | null,
    client: SessionClient = 'web',
  ): Promise<{
    accessToken: string;
    refresh: IssuedRefreshToken;
  }> {
    const rotation = presentedToken
      ? await this.refreshTokenService.rotate(presentedToken, client)
      : ({ kind: 'invalid' } as const);
    if (rotation.kind !== 'rotated') {
      throw new UnauthorizedException('Sesión inválida o expirada');
    }
    return {
      accessToken: this.jwtService.sign({
        email: rotation.email,
        role: rotation.role,
        sub: rotation.userId,
        version: rotation.tokenVersion,
      }),
      refresh: rotation.refresh,
    };
  }

  /** Logout of a cookie session whose access token is gone or expired. */
  async logoutWithRefreshToken(
    presentedToken: string | null,
    client: SessionClient = 'web',
  ): Promise<void> {
    const revoked = presentedToken
      ? await this.refreshTokenService.revokeFamilyOfToken(
          presentedToken,
          client,
        )
      : false;
    if (!revoked) {
      throw new UnauthorizedException('Sesión inválida o expirada');
    }
  }

  async logout(userId: string): Promise<void> {
    await this.userService.revokeSessions(userId);
    await this.refreshTokenService.revokeAllForUser(userId);
  }

  private async validateUser(
    email: string,
    password: string,
  ): Promise<User | null> {
    const user = await this.userService.getUserByEmailWithPassword(email);
    // Always run one bcrypt comparison (against a dummy hash when the account
    // or its hash is missing) so timing does not reveal whether it exists and
    // bcrypt never receives an undefined hash.
    const hash = user?.password || DUMMY_PASSWORD_HASH;
    const matches = await bcrypt.compare(password, hash);
    return user?.password && matches ? user : null;
  }

  private getAccessToken(user: UserResponseDto, tokenVersion: number): string {
    return this.jwtService.sign({
      email: user.email,
      role: user.role,
      sub: user.id,
      version: tokenVersion,
    });
  }
}
