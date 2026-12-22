import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { DeviceType, WebEventName } from './metrics.constants';

/**
 * Anonymous website event. It never stores the IP, the user agent or the
 * account: `visitor` is a keyed hash that changes every day, so it only tells
 * apart people within the same day.
 */
@Entity('web_events')
@Index('IDX_web_events_created_name', ['createdAt', 'name'])
export class WebEvent {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({ type: 'varchar', length: 20 })
  name: WebEventName;

  @Column({ type: 'varchar', length: 80 })
  path: string;

  @Column({ type: 'varchar', length: 40, nullable: true })
  label: string | null;

  /** Site or campaign the visit came from; null when direct or internal. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  source: string | null;

  @Column({ type: 'varchar', length: 10 })
  device: DeviceType;

  @Column({ type: 'char', length: 32 })
  visitor: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
