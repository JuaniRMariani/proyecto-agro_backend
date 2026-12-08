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
import { assertBcryptPasswordLength } from '../../common/validation/password-byte-length.validator';

/** bcrypt hash (cost 10) of a random throwaway value; matches no password. */
const DUMMY_PASSWORD_HASH =
  '$2b$10$65kWR2LyLNrTKaq8hP.LWO1BrqFFXhaLkEY3pGtzi8KIFbPweNgD6';

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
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
        'Error al mapear la respuesta de autenticacion',
      );
    }
    return mappedAuthResponse;
  }

  async register(userData: CreateUserDto): Promise<AuthResponseDto> {
    if (userData.role !== undefined && userData.role !== AccountRole.PRODUCER) {
      throw new BadRequestException(
        'No podés registrarte con un rol profesional. Creá tu cuenta como productor y pedí la verificación profesional desde tu perfil.',
      );
    }
    assertBcryptPasswordLength(userData.password);
    if (userData.password !== userData.passwordConfirmation) {
      throw new BadRequestException('Las contrasenas no coinciden');
    }
    const newUser = await this.userService.createUser(userData);
    const tokenVersion =
      (await this.userService.getUserTokenVersion(newUser.id)) ?? 0;
    const accessToken = this.getAccessToken(newUser, tokenVersion);
    return new AuthResponseDto({ accessToken, user: newUser });
  }

  async logout(userId: string): Promise<void> {
    await this.userService.revokeSessions(userId);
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
