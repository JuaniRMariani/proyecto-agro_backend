import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Someone who asked on the website to try the app or to hear of its launch. */
@Entity('early_access_requests')
export class EarlyAccessRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Trimmed and in lower case. */
  @Column({ type: 'varchar', length: 254, unique: true })
  email: string;

  /** True: wants to test before the launch. False: only the launch notice. */
  @Column({ type: 'boolean' })
  wantsToTest: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
