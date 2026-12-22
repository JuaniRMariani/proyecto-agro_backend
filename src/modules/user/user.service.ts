import {
  Injectable,
  Inject,
  ConflictException,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import type { IUserRepository } from './infra/user.repository';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { userMapperToResponseDto } from './user.mapper';
import { User } from './user.entity';
import { AccountRole } from './account-role.enum';
import { assertBcryptPasswordLength } from '../../common/validation/password-byte-length.validator';

function hasDatabaseErrorCode(error: unknown, expectedCode: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown };
  return candidate.code === expectedCode;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

@Injectable()
export class UserService {
  constructor(
    @Inject('IUserRepository') private readonly userRepository: IUserRepository,
  ) {}

  async getAllUsers(): Promise<UserResponseDto[]> {
    const users = await this.userRepository.findAll();
    return users
      .map((user) => userMapperToResponseDto(user))
      .filter((user): user is UserResponseDto => user !== null);
  }

  /** `{ isAdmin: true }` for admins, nothing for the rest. */
  async getAdminFlag(id: string): Promise<Pick<UserResponseDto, 'isAdmin'>> {
    return (await this.userRepository.isAdmin(id)) ? { isAdmin: true } : {};
  }

  async getUserById(id: string): Promise<UserResponseDto | null> {
    const user = await this.userRepository.findById(id);
    if (!user) return null;
    return userMapperToResponseDto(user);
  }

  async getUserTokenVersion(id: string): Promise<number | null> {
    const user = await this.userRepository.findById(id);
    return user?.tokenVersion ?? null;
  }

  /** Current session state, used to validate JWTs against the database. */
  async getAuthState(id: string): Promise<{
    tokenVersion: number;
    role: AccountRole;
    email: string;
  } | null> {
    const user = await this.userRepository.findById(id);
    if (!user) return null;
    return {
      tokenVersion: user.tokenVersion,
      role: user.role,
      email: user.email,
    };
  }

  /** Invalidates every JWT previously issued to the user. */
  async revokeSessions(id: string): Promise<void> {
    await this.userRepository.incrementTokenVersion(id);
  }

  async createUser(createUserDto: CreateUserDto): Promise<UserResponseDto> {
    assertBcryptPasswordLength(createUserDto.password);
    const hashedPassword = await bcrypt.hash(createUserDto.password, 10);
    try {
      const newUser = await this.userRepository.create({
        email: normalizeEmail(createUserDto.email),
        fullName: createUserDto.fullName.trim(),
        // Self-registration always creates producers; professional roles are
        // granted only through manual verification.
        role: AccountRole.PRODUCER,
        password: hashedPassword,
      });
      const mappedUser = userMapperToResponseDto(newUser);
      if (!mappedUser) throw new Error('Error al mapear el usuario creado');
      return mappedUser;
    } catch (error) {
      this.handleDbError(error);
    }
  }

  async updateUser(
    id: string,
    userData: Partial<UpdateUserDto>,
  ): Promise<UserResponseDto | null> {
    if (
      userData.passwordConfirmation !== undefined &&
      userData.password !== userData.passwordConfirmation
    ) {
      throw new BadRequestException('Las contraseñas no coinciden');
    }
    if (userData.email !== undefined) {
      // Login looks accounts up by the normalized email.
      userData.email = normalizeEmail(userData.email);
    }
    try {
      if (userData.password) {
        assertBcryptPasswordLength(userData.password);
        const hashedPassword = await bcrypt.hash(userData.password, 10);
        userData.password = hashedPassword;
      }
      delete userData.passwordConfirmation;
      const updatedUser = await this.userRepository.update(id, userData);
      const mappedUser = userMapperToResponseDto(updatedUser);
      if (!mappedUser) return null;
      return mappedUser;
    } catch (error) {
      this.handleDbError(error);
    }
  }

  async getUserByEmail(email: string): Promise<UserResponseDto | null> {
    const user = await this.userRepository.findByEmail(normalizeEmail(email));
    if (!user) return null;
    return userMapperToResponseDto(user);
  }

  async getUserByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepository.findByEmailWithPassword(normalizeEmail(email));
  }

  async getUserByGoogleSub(googleSub: string): Promise<UserResponseDto | null> {
    const user = await this.userRepository.findByGoogleSub(googleSub);
    if (!user) return null;
    return userMapperToResponseDto(user);
  }

  /** Creates a producer account from a verified Google identity. */
  async createGoogleUser(identity: {
    email: string;
    fullName: string;
    googleSub: string;
  }): Promise<UserResponseDto> {
    try {
      const newUser = await this.userRepository.createWithGoogle({
        email: normalizeEmail(identity.email),
        fullName: identity.fullName.trim(),
        googleSub: identity.googleSub,
      });
      const mappedUser = userMapperToResponseDto(newUser);
      if (!mappedUser) throw new Error('Error al mapear el usuario creado');
      return mappedUser;
    } catch (error) {
      this.handleDbError(error);
    }
  }

  /** Links a Google account; false if the user already has another one. */
  async linkGoogleAccount(id: string, googleSub: string): Promise<boolean> {
    return this.userRepository.linkGoogleSub(id, googleSub);
  }

  async changePassword(id: string, newPassword: string): Promise<void> {
    assertBcryptPasswordLength(newPassword);
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    return this.userRepository.changePassword(id, hashedPassword);
  }

  private handleDbError(error: unknown): never {
    if (hasDatabaseErrorCode(error, '23505')) {
      throw new ConflictException('El email ya está registrado en el sistema');
    }

    throw new InternalServerErrorException(
      'Error inesperado al crear el usuario',
    );
  }
}
