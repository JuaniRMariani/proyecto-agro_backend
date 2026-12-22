import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AccountRole } from '../user/account-role.enum';
import { UserResponseDto } from '../user/dto/user-response.dto';
import { User } from '../user/user.entity';
import { UserService } from '../user/user.service';
import { AuthService } from './auth.service';
import { RefreshTokenService } from './session/refresh-token.service';

jest.mock('bcrypt', () => ({ compare: jest.fn() }));

const comparePassword = bcrypt.compare as unknown as jest.MockedFunction<
  (plainText: string, hash: string) => Promise<boolean>
>;
type UserServiceMock = jest.Mocked<
  Pick<
    UserService,
    | 'createUser'
    | 'getUserByEmailWithPassword'
    | 'getUserTokenVersion'
    | 'revokeSessions'
    | 'getUserByEmail'
    | 'getUserByGoogleSub'
    | 'createGoogleUser'
    | 'linkGoogleAccount'
    | 'getAdminFlag'
  >
>;
type RefreshTokenServiceMock = jest.Mocked<
  Pick<
    RefreshTokenService,
    'issue' | 'rotate' | 'revokeAllForUser' | 'revokeFamilyOfToken'
  >
>;
type JwtServiceMock = jest.Mocked<Pick<JwtService, 'sign' | 'decode'>>;

function makeUser(): User {
  return Object.assign(new User(), {
    id: '11111111-1111-4111-8111-111111111111',
    email: 't@example.com',
    password: 'hashed',
    fullName: 'Test',
    role: AccountRole.PRODUCER,
    tokenVersion: 0,
    cows: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

function makeUserResponse(): UserResponseDto {
  return new UserResponseDto({
    id: '11111111-1111-4111-8111-111111111111',
    email: 't@example.com',
    fullName: 'Test',
    role: AccountRole.PRODUCER,
  });
}

describe('AuthService', () => {
  let service: AuthService;
  let userService: UserServiceMock;
  let jwtService: JwtServiceMock;
  let refreshTokens: RefreshTokenServiceMock;

  beforeEach(async () => {
    userService = {
      createUser: jest.fn(),
      getUserByEmailWithPassword: jest.fn(),
      getUserTokenVersion: jest.fn(),
      revokeSessions: jest.fn(),
      getUserByEmail: jest.fn(),
      getUserByGoogleSub: jest.fn(),
      createGoogleUser: jest.fn(),
      linkGoogleAccount: jest.fn(),
      getAdminFlag: jest.fn().mockResolvedValue({}),
    };
    jwtService = { sign: jest.fn(), decode: jest.fn() };
    refreshTokens = {
      issue: jest.fn(),
      rotate: jest.fn(),
      revokeAllForUser: jest.fn(),
      revokeFamilyOfToken: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UserService, useValue: userService },
        { provide: JwtService, useValue: jwtService },
        { provide: RefreshTokenService, useValue: refreshTokens },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  it('normalizes email on login and returns a role-bearing token', async () => {
    userService.getUserByEmailWithPassword.mockResolvedValue(makeUser());
    comparePassword.mockResolvedValue(true);
    jwtService.sign.mockReturnValue('token');

    const result = await service.login({
      email: ' T@EXAMPLE.COM ',
      password: 'plain',
    });

    expect(userService.getUserByEmailWithPassword.mock.calls).toContainEqual([
      't@example.com',
    ]);
    expect(result.accessToken).toBe('token');
    expect(result.user.role).toBe(AccountRole.PRODUCER);
  });

  it('returns 401 for an unknown email and still runs bcrypt', async () => {
    userService.getUserByEmailWithPassword.mockResolvedValue(null);
    comparePassword.mockResolvedValue(false);

    await expect(
      service.login({ email: 'missing@example.com', password: 'bad' }),
    ).rejects.toThrow(
      new UnauthorizedException('Email o contraseña incorrectos'),
    );
    expect(comparePassword).toHaveBeenLastCalledWith(
      'bad',
      expect.stringMatching(/^\$2b\$10\$/),
    );
  });

  it('returns the same 401 for a wrong password', async () => {
    userService.getUserByEmailWithPassword.mockResolvedValue(makeUser());
    comparePassword.mockResolvedValue(false);

    await expect(
      service.login({ email: 't@example.com', password: 'bad' }),
    ).rejects.toThrow(
      new UnauthorizedException('Email o contraseña incorrectos'),
    );
    expect(comparePassword).toHaveBeenLastCalledWith('bad', 'hashed');
  });

  it('never passes an undefined hash to bcrypt', async () => {
    userService.getUserByEmailWithPassword.mockResolvedValue(
      Object.assign(makeUser(), { password: undefined }),
    );
    comparePassword.mockResolvedValue(true);

    await expect(
      service.login({ email: 't@example.com', password: 'x' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(comparePassword.mock.calls.at(-1)?.[1]).toEqual(expect.any(String));
  });

  it('registers a user when passwords match', async () => {
    userService.createUser.mockResolvedValue(makeUserResponse());
    userService.getUserTokenVersion.mockResolvedValue(0);
    jwtService.sign.mockReturnValue('token');

    const result = await service.register({
      fullName: 'Test',
      email: 't@example.com',
      password: 'pass12',
      passwordConfirmation: 'pass12',
    });

    expect(result.accessToken).toBe('token');
    expect(userService.createUser.mock.calls).toHaveLength(1);
    expect(jwtService.sign.mock.calls).toContainEqual([
      {
        email: 't@example.com',
        role: AccountRole.PRODUCER,
        sub: '11111111-1111-4111-8111-111111111111',
        version: 0,
      },
    ]);
  });

  it.each([AccountRole.VETERINARIAN, AccountRole.PROFESSIONAL])(
    'rejects self-registration with the privileged role %s',
    async (role) => {
      await expect(
        service.register({
          fullName: 'Test',
          email: 't@example.com',
          password: 'pass12',
          passwordConfirmation: 'pass12',
          role,
        }),
      ).rejects.toThrow(
        new BadRequestException(
          'No podés registrarte con un rol profesional. Creá tu cuenta como productor y pedí la verificación profesional desde tu perfil.',
        ),
      );
      expect(userService.createUser).not.toHaveBeenCalled();
    },
  );

  it('accepts an explicit producer role on registration', async () => {
    userService.createUser.mockResolvedValue(makeUserResponse());
    userService.getUserTokenVersion.mockResolvedValue(0);
    jwtService.sign.mockReturnValue('token');

    await expect(
      service.register({
        fullName: 'Test',
        email: 't@example.com',
        password: 'pass12',
        passwordConfirmation: 'pass12',
        role: AccountRole.PRODUCER,
      }),
    ).resolves.toMatchObject({ user: { role: AccountRole.PRODUCER } });
  });

  it('rejects mismatched registration passwords', async () => {
    await expect(
      service.register({
        fullName: 'Test',
        email: 't@example.com',
        password: 'pass12',
        passwordConfirmation: 'other1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects registration passwords longer than 72 UTF-8 bytes', async () => {
    const oversizedPassword = String.fromCodePoint(0x1f404).repeat(19);

    await expect(
      service.register({
        fullName: 'Test',
        email: 't@example.com',
        password: oversizedPassword,
        passwordConfirmation: oversizedPassword,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(userService.createUser.mock.calls).toHaveLength(0);
  });

  it('revokes every issued token on logout by bumping tokenVersion', async () => {
    await service.logout('11111111-1111-4111-8111-111111111111');
    expect(userService.revokeSessions.mock.calls).toEqual([
      ['11111111-1111-4111-8111-111111111111'],
    ]);
  });

  it('revokes refresh tokens together with the session version on logout', async () => {
    await service.logout('user-1');
    expect(refreshTokens.revokeAllForUser.mock.calls).toEqual([['user-1']]);
  });

  it('refreshes a web session with a rotated token and a fresh access token', async () => {
    const refresh = { token: 'fake-new-refresh', expiresAt: new Date() };
    refreshTokens.rotate.mockResolvedValue({
      kind: 'rotated',
      userId: 'user-1',
      email: 't@example.com',
      role: AccountRole.PRODUCER,
      tokenVersion: 3,
      refresh,
    });
    jwtService.sign.mockReturnValue('fake-access');

    await expect(
      service.refreshWebSession('fake-old-refresh'),
    ).resolves.toEqual({
      accessToken: 'fake-access',
      refresh,
    });
    expect(jwtService.sign.mock.calls[0][0]).toMatchObject({
      sub: 'user-1',
      version: 3,
    });
  });

  it.each([null, 'fake-unknown'])(
    'rejects an invalid refresh token (%s)',
    async (token) => {
      refreshTokens.rotate.mockResolvedValue({ kind: 'invalid' });
      await expect(service.refreshWebSession(token)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    },
  );

  it('logs out with only a refresh token and rejects unknown ones', async () => {
    refreshTokens.revokeFamilyOfToken.mockResolvedValueOnce(true);
    await expect(
      service.logoutWithRefreshToken('fake-refresh'),
    ).resolves.toBeUndefined();

    refreshTokens.revokeFamilyOfToken.mockResolvedValueOnce(false);
    await expect(
      service.logoutWithRefreshToken('fake-unknown'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.logoutWithRefreshToken(null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  describe('loginWithGoogle', () => {
    const identity = {
      sub: 'google-sub',
      email: 't@example.com',
      fullName: 'Test Google',
    };

    beforeEach(() => {
      userService.getUserTokenVersion.mockResolvedValue(3);
      jwtService.sign.mockReturnValue('token');
    });

    it('signs in the account already linked to the Google id', async () => {
      userService.getUserByGoogleSub.mockResolvedValue(makeUserResponse());

      const result = await service.loginWithGoogle(identity);

      expect(result.accessToken).toBe('token');
      expect(result.user.id).toBe(makeUserResponse().id);
      expect(userService.getUserByEmail.mock.calls).toHaveLength(0);
      expect(userService.createGoogleUser.mock.calls).toHaveLength(0);
      expect(jwtService.sign.mock.calls[0][0]).toEqual(
        expect.objectContaining({ sub: makeUserResponse().id, version: 3 }),
      );
    });

    it('links an existing account with the same email', async () => {
      userService.getUserByGoogleSub.mockResolvedValue(null);
      userService.getUserByEmail.mockResolvedValue(makeUserResponse());
      userService.linkGoogleAccount.mockResolvedValue(true);

      const result = await service.loginWithGoogle(identity);

      expect(userService.linkGoogleAccount.mock.calls).toEqual([
        [makeUserResponse().id, 'google-sub'],
      ]);
      expect(userService.createGoogleUser.mock.calls).toHaveLength(0);
      expect(result.user.email).toBe('t@example.com');
    });

    it('refuses an account already linked to another Google id', async () => {
      userService.getUserByGoogleSub.mockResolvedValue(null);
      userService.getUserByEmail.mockResolvedValue(makeUserResponse());
      userService.linkGoogleAccount.mockResolvedValue(false);

      await expect(service.loginWithGoogle(identity)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(jwtService.sign.mock.calls).toHaveLength(0);
    });

    it('creates a producer account for a new Google user', async () => {
      userService.getUserByGoogleSub.mockResolvedValue(null);
      userService.getUserByEmail.mockResolvedValue(null);
      userService.createGoogleUser.mockResolvedValue(makeUserResponse());

      const result = await service.loginWithGoogle(identity);

      expect(userService.createGoogleUser.mock.calls).toEqual([
        [
          {
            email: 't@example.com',
            fullName: 'Test Google',
            googleSub: 'google-sub',
          },
        ],
      ]);
      expect(result.accessToken).toBe('token');
    });
  });
});
