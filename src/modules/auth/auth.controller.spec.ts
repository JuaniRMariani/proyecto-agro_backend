import { Test, TestingModule } from '@nestjs/testing';
import type { AuthenticatedRequest } from '../../common/auth/authenticated-request.interface';
import { AccountRole } from '../user/account-role.enum';
import { AuthController } from './auth.controller';
import type { AuthResponseDto } from './dto/auth-response.dto';
import { AuthService } from './auth.service';
import { PasswordResetRequestResponseDto } from './password-reset/dto/password-reset-response.dto';
import { PasswordResetVerifyResponseDto } from './password-reset/dto/password-reset-response.dto';
import { PasswordResetService } from './password-reset/password-reset.service';
import { UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SessionCookiesService } from './session/session-cookies.service';
import { GoogleIdTokenVerifier } from './google/google-id-token.verifier';

type AuthServiceMock = jest.Mocked<
  Pick<
    AuthService,
    | 'login'
    | 'register'
    | 'logout'
    | 'logoutWithRefreshToken'
    | 'startWebSession'
    | 'refreshWebSession'
    | 'loginWithGoogle'
  >
>;
type PasswordResetServiceMock = jest.Mocked<
  Pick<PasswordResetService, 'requestReset' | 'verifyReset' | 'confirmReset'>
>;

const authResponse: AuthResponseDto = {
  accessToken: 'token',
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'Test',
    email: 't@example.com',
    role: AccountRole.PRODUCER,
  },
};
const request: AuthenticatedRequest = {
  headers: { authorization: 'Bearer token' },
  user: {
    userId: authResponse.user.id,
    email: authResponse.user.email,
    role: AccountRole.PRODUCER,
  },
};

describe('AuthController', () => {
  let controller: AuthController;
  let authService: AuthServiceMock;
  let passwordResetService: PasswordResetServiceMock;
  let sessionCookies: jest.Mocked<Pick<SessionCookiesService, 'set' | 'clear'>>;
  let googleVerifier: jest.Mocked<Pick<GoogleIdTokenVerifier, 'verify'>>;
  const response = {} as Response;

  beforeEach(async () => {
    authService = {
      login: jest.fn(),
      register: jest.fn(),
      logout: jest.fn(),
      logoutWithRefreshToken: jest.fn(),
      startWebSession: jest.fn(),
      refreshWebSession: jest.fn(),
      loginWithGoogle: jest.fn(),
    };
    googleVerifier = { verify: jest.fn() };
    sessionCookies = { set: jest.fn(), clear: jest.fn() };
    passwordResetService = {
      requestReset: jest.fn(),
      verifyReset: jest.fn(),
      confirmReset: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: PasswordResetService, useValue: passwordResetService },
        { provide: SessionCookiesService, useValue: sessionCookies },
        { provide: GoogleIdTokenVerifier, useValue: googleVerifier },
      ],
    }).compile();
    controller = module.get(AuthController);
  });

  it('delegates login and registration', async () => {
    authService.login.mockResolvedValue(authResponse);
    authService.register.mockResolvedValue(authResponse);

    await expect(
      controller.login(
        { email: 't@example.com', password: 'pass' },
        undefined,
        response,
      ),
    ).resolves.toEqual(authResponse);
    await expect(
      controller.register(
        {
          fullName: 'Test',
          email: 't@example.com',
          password: 'pass12',
          passwordConfirmation: 'pass12',
        },
        undefined,
        response,
      ),
    ).resolves.toEqual(authResponse);
  });

  it('delegates logout for the authenticated user', async () => {
    await controller.logout(request, undefined, {}, response);
    expect(authService.logout.mock.calls).toContainEqual([
      authResponse.user.id,
    ]);
    expect(sessionCookies.clear.mock.calls).toEqual([[response]]);
  });

  it('only sets cookies on login when the client is web', async () => {
    authService.login.mockResolvedValue(authResponse);
    authService.startWebSession.mockResolvedValue({
      token: 'fake-refresh',
      expiresAt: new Date(),
    });
    const credentials = { email: 't@example.com', password: 'pass' };

    await controller.login(credentials, undefined, response);
    expect(sessionCookies.set.mock.calls).toHaveLength(0);

    await expect(
      controller.login(credentials, 'Web', response),
    ).resolves.toEqual(authResponse);
    expect(sessionCookies.set.mock.calls).toEqual([
      [response, 'token', 'fake-refresh'],
    ]);
  });

  it('refreshes from the odc_rt cookie and clears cookies when it is invalid', async () => {
    const cookieRequest = {
      headers: { cookie: 'odc_rt=fake-refresh' },
    } as Request;
    authService.refreshWebSession.mockResolvedValueOnce({
      accessToken: 'fake-access',
      refresh: { token: 'fake-next', expiresAt: new Date() },
    });

    await expect(
      controller.refresh(cookieRequest, undefined, {}, response),
    ).resolves.toEqual({
      success: true,
    });
    expect(authService.refreshWebSession.mock.calls[0]).toEqual([
      'fake-refresh',
    ]);
    expect(sessionCookies.set.mock.calls).toEqual([
      [response, 'fake-access', 'fake-next'],
    ]);

    authService.refreshWebSession.mockRejectedValueOnce(
      new UnauthorizedException(),
    );
    await expect(
      controller.refresh(cookieRequest, undefined, {}, response),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessionCookies.clear.mock.calls).toEqual([[response]]);
  });

  it('gives android a refreshToken in the body and sets no cookies', async () => {
    authService.login.mockResolvedValue({ ...authResponse });
    authService.startWebSession.mockResolvedValue({
      token: 'fake-mobile-refresh',
      expiresAt: new Date(),
    });
    const result = await controller.login(
      { email: 't@example.com', password: 'pass' },
      'Android',
      response,
    );
    expect(result).toMatchObject({
      accessToken: 'token',
      refreshToken: 'fake-mobile-refresh',
    });
    expect(authService.startWebSession.mock.calls[0]).toEqual([
      authResponse.user.id,
      'android',
    ]);
    expect(sessionCookies.set.mock.calls).toHaveLength(0);
  });

  it('refreshes android sessions from the body and does not touch cookies', async () => {
    authService.refreshWebSession.mockResolvedValueOnce({
      accessToken: 'fake-access',
      refresh: { token: 'fake-next', expiresAt: new Date() },
    });
    const result = await controller.refresh(
      { headers: {} } as Request,
      'android',
      { refreshToken: 'fake-body-token' },
      response,
    );
    expect(result).toEqual({
      accessToken: 'fake-access',
      refreshToken: 'fake-next',
    });
    expect(authService.refreshWebSession.mock.calls[0]).toEqual([
      'fake-body-token',
      'android',
    ]);
    expect(sessionCookies.set.mock.calls).toHaveLength(0);

    authService.refreshWebSession.mockRejectedValueOnce(
      new UnauthorizedException(),
    );
    await expect(
      controller.refresh({ headers: {} } as Request, 'android', {}, response),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessionCookies.clear.mock.calls).toHaveLength(0);
  });

  it('logs out android with only a refresh token in the body', async () => {
    await controller.logout(
      { headers: {} },
      'android',
      { refreshToken: 'fake-body-token' },
      response,
    );
    expect(authService.logoutWithRefreshToken.mock.calls).toEqual([
      ['fake-body-token', 'android'],
    ]);
    expect(authService.logout.mock.calls).toHaveLength(0);
  });

  it('exposes the three-step password reset contract', async () => {
    const requestId = '22222222-2222-4222-8222-222222222222';
    passwordResetService.requestReset.mockResolvedValue(
      new PasswordResetRequestResponseDto(requestId),
    );
    passwordResetService.verifyReset.mockResolvedValue(
      new PasswordResetVerifyResponseDto('reset-token'),
    );

    await expect(
      controller.requestPasswordReset({ email: 't@example.com' }),
    ).resolves.toEqual({ requestId });
    await expect(
      controller.verifyPasswordReset({ requestId, code: '123456' }),
    ).resolves.toEqual({ resetToken: 'reset-token' });
    await controller.confirmPasswordReset({
      requestId,
      resetToken: 'reset-token',
      password: 'newpass',
      passwordConfirmation: 'newpass',
    });
    expect(passwordResetService.confirmReset.mock.calls).toHaveLength(1);
  });

  it('verifies the Google token before signing in with it', async () => {
    const identity = {
      sub: 'google-sub',
      email: 't@example.com',
      fullName: 'Test',
    };
    googleVerifier.verify.mockResolvedValue(identity);
    authService.loginWithGoogle.mockResolvedValue(authResponse);

    await expect(
      controller.google({ idToken: 'id-token' }, undefined, response),
    ).resolves.toEqual(authResponse);
    expect(googleVerifier.verify.mock.calls).toEqual([['id-token']]);
    expect(authService.loginWithGoogle.mock.calls).toEqual([[identity]]);
  });

  it('does not sign in when the Google token is rejected', async () => {
    googleVerifier.verify.mockRejectedValue(new UnauthorizedException());

    await expect(
      controller.google({ idToken: 'bad' }, undefined, response),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authService.loginWithGoogle.mock.calls).toHaveLength(0);
  });
});
