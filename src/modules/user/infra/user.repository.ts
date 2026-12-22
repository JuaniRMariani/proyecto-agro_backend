import { CreateUserDto } from '../dto/create-user.dto';
import { UpdateUserDto } from '../dto/update-user.dto';
import { User } from '../user.entity';

export interface IUserRepository {
  findAll(): Promise<User[]>;
  findById(id: string): Promise<User | null>;
  isAdmin(id: string): Promise<boolean>;
  create(user: Partial<CreateUserDto>): Promise<User>;
  update(id: string, user: Partial<UpdateUserDto>): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  findByEmailWithPassword(email: string): Promise<User | null>;
  changePassword(id: string, newPassword: string): Promise<void>;
  incrementTokenVersion(id: string): Promise<void>;
  findByGoogleSub(googleSub: string): Promise<User | null>;
  createWithGoogle(user: {
    email: string;
    fullName: string;
    googleSub: string;
  }): Promise<User>;
  /** Links only if the account has no Google id yet; false otherwise. */
  linkGoogleSub(id: string, googleSub: string): Promise<boolean>;
}
