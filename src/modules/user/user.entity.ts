import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  OneToMany,
  UpdateDateColumn,
} from 'typeorm';
import { Cow } from '../cow/cow.entity';
import { AccountRole } from './account-role.enum';

@Entity()
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  fullName: string;

  @Column({ unique: true })
  email: string;

  @Column({
    type: 'enum',
    enum: AccountRole,
    enumName: 'user_account_role_enum',
    default: AccountRole.PRODUCER,
  })
  role: AccountRole;

  @Column({ type: 'integer', default: 0 })
  tokenVersion: number;

  /** Null for accounts created with Google that never set a password. */
  @Column({ type: 'varchar', select: false, nullable: true })
  password: string | null;

  /** Google account id (`sub`) once the account signed in with Google. */
  @Column({
    type: 'varchar',
    length: 255,
    unique: true,
    nullable: true,
    select: false,
  })
  googleSub: string | null;

  /** Opens the metrics panel. Only set by hand (scripts/admin-grant.ts). */
  @Column({ type: 'boolean', default: false })
  isAdmin: boolean;

  @OneToMany(() => Cow, (cow) => cow.user)
  cows: Cow[];

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
