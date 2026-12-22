import { Injectable, NotFoundException } from '@nestjs/common';
import { IUserRepository } from './user.repository';
import { readIsAdmin } from '../admin-flag';
import { User } from '../user.entity';
import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateUserDto } from '../dto/update-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { RefreshToken } from '../../auth/session/refresh-token.entity';
import { AccountRole } from '../account-role.enum';

@Injectable()
export class UserTypeOrmRepository implements IUserRepository {
  constructor(@InjectRepository(User) private typeOrmRepo: Repository<User>) {}

  async findAll(): Promise<User[]> {
    return await this.typeOrmRepo.find();
  }

  async findById(id: string): Promise<User | null> {
    return await this.typeOrmRepo.findOneBy({ id });
  }

  isAdmin(id: string): Promise<boolean> {
    return readIsAdmin(this.typeOrmRepo.manager, id);
  }

  async create(user: Partial<CreateUserDto>): Promise<User> {
    const newUser = this.typeOrmRepo.create(user);
    return await this.typeOrmRepo.save(newUser);
  }

  async update(id: string, user: Partial<UpdateUserDto>): Promise<User> {
    return this.typeOrmRepo.manager.transaction(async (manager) => {
      const existingUser = await manager.findOne(User, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!existingUser) {
        throw new NotFoundException('Usuario no encontrado');
      }
      if (user.email !== undefined && user.email !== existingUser.email) {
        // Google vouched for the previous email only: the new one is unverified.
        existingUser.googleSub = null;
      }
      manager.merge(User, existingUser, user);
      if (user.password !== undefined) {
        existingUser.tokenVersion += 1;
        // A new password ends every refresh family (web and mobile).
        await manager.update(
          RefreshToken,
          { userId: id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
      }
      return manager.save(User, existingUser);
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return await this.typeOrmRepo.findOneBy({ email });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return await this.typeOrmRepo
      .createQueryBuilder('user')
      .where('user.email = :email', { email })
      .addSelect('user.password')
      .getOne();
  }

  async changePassword(id: string, newPassword: string): Promise<void> {
    await this.update(id, { password: newPassword });
  }

  async incrementTokenVersion(id: string): Promise<void> {
    await this.typeOrmRepo.increment({ id }, 'tokenVersion', 1);
  }

  async findByGoogleSub(googleSub: string): Promise<User | null> {
    return await this.typeOrmRepo.findOneBy({ googleSub });
  }

  async createWithGoogle(user: {
    email: string;
    fullName: string;
    googleSub: string;
  }): Promise<User> {
    const newUser = this.typeOrmRepo.create({
      ...user,
      role: AccountRole.PRODUCER,
      password: null,
    });
    return await this.typeOrmRepo.save(newUser);
  }

  /**
   * Password sign-up never verifies the email, so whoever created the account
   * may not own it. Google does prove ownership: linking drops the previous
   * password and ends every open session.
   */
  async linkGoogleSub(id: string, googleSub: string): Promise<boolean> {
    return this.typeOrmRepo.manager.transaction(async (manager) => {
      const result = await manager.update(
        User,
        { id, googleSub: IsNull() },
        {
          googleSub,
          password: null,
          tokenVersion: () => '"tokenVersion" + 1',
        },
      );
      if (!result.affected) return false;
      await manager.update(
        RefreshToken,
        { userId: id, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      return true;
    });
  }
}
