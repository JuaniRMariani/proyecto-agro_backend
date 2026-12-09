import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../user/user.entity';
import { Cow } from './cow.entity';
import { CowTransferStatus } from './cow-transfer-status.enum';

/**
 * Ownership only moves once the recipient accepts. At most one request per
 * cow can be pending (partial unique index created by the migration).
 */
@Entity('cow_transfer_requests')
@Index('IDX_cow_transfer_requests_recipient_status', ['toUserId', 'status'])
export class CowTransferRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Cow, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cowId' })
  cow: Cow;

  @Column({ type: 'uuid' })
  cowId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fromUserId' })
  fromUser: User;

  @Column({ type: 'uuid' })
  fromUserId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'toUserId' })
  toUser: User;

  @Column({ type: 'uuid' })
  toUserId: string;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({
    type: 'enum',
    enum: CowTransferStatus,
    enumName: 'cow_transfer_status_enum',
    default: CowTransferStatus.PENDING,
  })
  status: CowTransferStatus;

  @Column({ type: 'timestamptz', nullable: true })
  respondedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
