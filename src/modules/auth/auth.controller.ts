import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Request,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest, Response } from 'express';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../../common/auth/authenticated-request.interface';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { CreateUserDto } from '../user/dto/create-user.dto';
import { AuthService } from './auth.service';
import { AuthResponseDto } from './dto/auth-response.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { LoginUserDto } from './dto/login-user.dto';
import { GoogleIdTokenVerifier } from './google/google-id-token.verifier';
import { ConfirmPasswordResetDto } from './password-reset/dto/confirm-password-reset.dto';
import {
  PasswordResetRequestResponseDto,
  PasswordResetVerifyResponseDto,
} from './password-reset/dto/password-reset-response.dto';
import { RequestPasswordResetDto } from './password-reset/dto/request-password-reset.dto';
import { VerifyPasswordResetDto } from './password-reset/dto/verify-password-reset.dto';
import { PasswordResetService } from './password-reset/password-reset.service';
import { Throttle } from '@nestjs/throttler';
import { OptionalJwtAuthGuard } from '../../common/auth/optional-jwt-auth.guard';
import { SkipCookieCsrf } from '../../common/auth/cookie-csrf.guard';
import {
  ANDROID_CLIENT,
  CLIENT_HEADER,
  parseSessionClient,
  REFRESH_COOKIE_NAME,
  type SessionClient,
} from './auth.constants';
import {
  MobileTokensResponseDto,
  RefreshTokenBodyDto,
} from './dto/refresh-token-body.dto';
import { readCookie } from './session/cookies';
import { SessionCookiesService } from './session/session-cookies.service';

@Controller('auth')
@ApiTags('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordResetService: PasswordResetService,
    private readonly sessionCookies: SessionCookiesService,
    private readonly googleVerifier: GoogleIdTokenVerifier,
  ) {}

  @ResponseMessage('Usuario logueado exitosamente')
  @Post('login')
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOkResponse({
    type: AuthResponseDto,
    description:
      'With header `X-Client: web` the session is also set as httpOnly cookies (`odc_at`, `odc_rt`); with `X-Client: android` the body also carries `refreshToken`.',
  })
  async login(
    @Body() loginData: LoginUserDto,
    @Headers(CLIENT_HEADER) client: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const auth = await this.authService.login(loginData);
    return this.attachSession(auth, client, response);
  }

  @ResponseMessage('Sesión renovada exitosamente')
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  // Per IP; mobile users behind carrier NAT share it, and a client refreshes
  // about once an hour, so this is generous without allowing brute force.
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOkResponse({
    schema: { example: { success: true } },
    description:
      'Web: rotates the `odc_rt` cookie and sets new cookies (`{ success: true }`). Android (`X-Client: android` + body `{ refreshToken }`): returns `{ accessToken, refreshToken }`. 401 if missing, invalid, reused, expired or revoked.',
  })
  async refresh(
    @Req() request: ExpressRequest,
    @Headers(CLIENT_HEADER) clientHeader: string | undefined,
    @Body() body: RefreshTokenBodyDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true } | MobileTokensResponseDto> {
    if (parseSessionClient(clientHeader) === ANDROID_CLIENT) {
      // Body mode: no ambient credentials, so no CSRF header is needed.
      const session = await this.authService.refreshWebSession(
        body?.refreshToken ?? null,
        ANDROID_CLIENT,
      );
      return new MobileTokensResponseDto({
        accessToken: session.accessToken,
        refreshToken: session.refresh.token,
      });
    }
    try {
      const session = await this.authService.refreshWebSession(
        readCookie(request.headers.cookie, REFRESH_COOKIE_NAME),
      );
      this.sessionCookies.set(
        response,
        session.accessToken,
        session.refresh.token,
      );
      return { success: true };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        this.sessionCookies.clear(response);
      }
      throw error;
    }
  }

  @ResponseMessage('Usuario registrado exitosamente')
  @Post('register')
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @ApiCreatedResponse({ type: AuthResponseDto })
  async register(
    @Body() userData: CreateUserDto,
    @Headers(CLIENT_HEADER) client: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const auth = await this.authService.register(userData);
    return this.attachSession(auth, client, response);
  }

  @ResponseMessage('Usuario logueado exitosamente')
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOkResponse({
    type: AuthResponseDto,
    description:
      'Signs in (or signs up, as producer) with a Google ID token. Links an existing account with the same email. Same session handling as `login` (`X-Client: web` / `android`). 503 if `GOOGLE_CLIENT_ID` is not set.',
  })
  async google(
    @Body() body: GoogleLoginDto,
    @Headers(CLIENT_HEADER) client: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const identity = await this.googleVerifier.verify(body.idToken);
    const auth = await this.authService.loginWithGoogle(identity);
    return this.attachSession(auth, client, response);
  }

  @ResponseMessage('Usuario deslogeado exitosamente')
  @UseGuards(OptionalJwtAuthGuard)
  @Post('logout')
  @ApiOkResponse({
    schema: { example: { message: 'Usuario deslogeado exitosamente' } },
    description:
      'Needs a valid access token (Bearer or `odc_at`) or just a valid refresh token: the `odc_rt` cookie (web) or body `{ refreshToken }` with `X-Client: android`. Clears the web cookies.',
  })
  async logout(
    @Request() request: Partial<AuthenticatedRequest>,
    @Headers(CLIENT_HEADER) clientHeader: string | undefined,
    @Body() body: RefreshTokenBodyDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const android = parseSessionClient(clientHeader) === ANDROID_CLIENT;
    try {
      if (request.user) {
        await this.authService.logout(request.user.userId);
      } else if (android) {
        await this.authService.logoutWithRefreshToken(
          body?.refreshToken ?? null,
          ANDROID_CLIENT,
        );
      } else {
        await this.authService.logoutWithRefreshToken(
          readCookie(request.headers?.cookie, REFRESH_COOKIE_NAME),
        );
      }
    } finally {
      this.sessionCookies.clear(response);
    }
  }

  @ResponseMessage(
    'Si el correo está registrado, recibirás un código de recuperacion',
  )
  @Post('password-reset/request')
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 3, ttl: 10 * 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PasswordResetRequestResponseDto })
  requestPasswordReset(
    @Body() body: RequestPasswordResetDto,
  ): Promise<PasswordResetRequestResponseDto> {
    return this.passwordResetService.requestReset(body);
  }

  @ResponseMessage('Código verificado exitosamente')
  @Post('password-reset/verify')
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: PasswordResetVerifyResponseDto })
  verifyPasswordReset(
    @Body() body: VerifyPasswordResetDto,
  ): Promise<PasswordResetVerifyResponseDto> {
    return this.passwordResetService.verifyReset(body);
  }

  @ResponseMessage('Contraseña restablecida exitosamente')
  @Post('password-reset/confirm')
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    schema: { example: { message: 'Contraseña restablecida exitosamente' } },
  })
  confirmPasswordReset(@Body() body: ConfirmPasswordResetDto): Promise<void> {
    return this.passwordResetService.confirmReset(body);
  }

  /** Adds the refresh token (android) or session cookies (web) to a login. */
  private async attachSession(
    auth: AuthResponseDto,
    clientHeader: string | undefined,
    response: Response,
  ): Promise<AuthResponseDto> {
    const client: SessionClient | null = parseSessionClient(clientHeader);
    if (client === null) return auth;
    const refresh = await this.authService.startWebSession(
      auth.user.id,
      client,
    );
    if (client === 'web') {
      this.sessionCookies.set(response, auth.accessToken, refresh.token);
      return auth;
    }
    return new AuthResponseDto({ ...auth, refreshToken: refresh.token });
  }
}
