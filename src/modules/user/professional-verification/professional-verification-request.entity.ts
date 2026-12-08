import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../user.entity';
import { AccountRole } from '../account-role.enum';
import { ProfessionalVerificationStatus } from './professional-verification-status.enum';

@Entity('professional_verification_requests')
@Unique('UQ_professional_verification_requests_user', ['userId'])
export class ProfessionalVerificationRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({
    type: 'enum',
    enum: AccountRole,
    enumName: 'user_account_role_enum',
  })
  requestedRole: AccountRole;

  @Column({ type: 'varchar', length: 50 })
  licenseNumber: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({
    type: 'enum',
    enum: ProfessionalVerificationStatus,
    enumName: 'professional_verification_status_enum',
    default: ProfessionalVerificationStatus.PENDING,
  })
  status: ProfessionalVerificationStatus;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
