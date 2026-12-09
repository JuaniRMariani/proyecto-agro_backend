import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import type { SessionClient } from '../auth.constants';

/**
 * One row per issued refresh token. Tokens are opaque; only their SHA-256 is
 * stored. Every rotation keeps the same `familyId`, so replaying an already
 * rotated token reveals theft and revokes the whole family.
 */
@Entity('refresh_tokens')
@Unique('UQ_refresh_tokens_token_hash', ['tokenHash'])
@Index('IDX_refresh_tokens_expires', ['expiresAt'])
export class RefreshToken {
  @PrimaryColumn('uuid')
  id: string;

  @Index('IDX_refresh_tokens_user')
  @Column({ type: 'uuid' })
  userId: string;

  @Index('IDX_refresh_tokens_family')
  @Column({ type: 'uuid' })
  familyId: string;

  @Column({ type: 'char', length: 64 })
  tokenHash: string;

  /** Which client owns the family; decides TTL and the presentation mode. */
  @Column({ type: 'varchar', length: 16, default: 'web' })
  client: SessionClient;

  /** Session version at issue time; a bump (logout, password change) kills it. */
  @Column({ type: 'integer' })
  tokenVersion: number;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  /** Set when this spent token was replayed once inside the grace window. */
  @Column({ type: 'timestamptz', nullable: true })
  graceUsedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  replacedById: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
