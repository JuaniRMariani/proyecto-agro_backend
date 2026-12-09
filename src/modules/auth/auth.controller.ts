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
import { LoginUserDto } from './dto/login-user.dto';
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
  CLIENT_HEADER,
  REFRESH_COOKIE_NAME,
  WEB_CLIENT,
} from './auth.constants';
import { readCookie } from './session/cookies';
import { SessionCookiesService } from './session/session-cookies.service';

@Controller('auth')
@ApiTags('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordResetService: PasswordResetService,
    private readonly sessionCookies: SessionCookiesService,
  ) {}

  @ResponseMessage('Usuario logueado exitosamente')
  @Post('login')
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOkResponse({
    type: AuthResponseDto,
    description:
      'With header `X-Client: web` the session is also set as httpOnly cookies (`odc_at`, `odc_rt`); the body is unchanged.',
  })
  async login(
    @Body() loginData: LoginUserDto,
    @Headers(CLIENT_HEADER) client: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const auth = await this.authService.login(loginData);
    if (client?.trim().toLowerCase() === WEB_CLIENT) {
      const refresh = await this.authService.startWebSession(auth.user.id);
      this.sessionCookies.set(response, auth.accessToken, refresh.token);
    }
    return auth;
  }

  @ResponseMessage('Sesión renovada exitosamente')
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOkResponse({
    schema: { example: { success: true } },
    description:
      'Rotates the `odc_rt` cookie and sets new `odc_at`/`odc_rt` cookies. 401 if the refresh token is missing, invalid, reused or expired.',
  })
  async refresh(
    @Req() request: ExpressRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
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
  register(@Body() userData: CreateUserDto): Promise<AuthResponseDto> {
    return this.authService.register(userData);
  }

  @ResponseMessage('Usuario deslogeado exitosamente')
  @UseGuards(OptionalJwtAuthGuard)
  @Post('logout')
  @ApiOkResponse({
    schema: { example: { message: 'Usuario deslogeado exitosamente' } },
    description:
      'Needs a valid access token (Bearer or `odc_at`) or, for web sessions, just a valid `odc_rt` cookie. Clears both cookies.',
  })
  async logout(
    @Request() request: Partial<AuthenticatedRequest>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    try {
      if (request.user) {
        await this.authService.logout(request.user.userId);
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
}
