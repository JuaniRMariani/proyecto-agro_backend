import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { DataSource, IsNull, LessThan } from 'typeorm';
import { User } from '../../user/user.entity';
import { REFRESH_TOKEN_TTL_SECONDS } from '../auth.constants';
import { RefreshToken } from './refresh-token.entity';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export type RotationResult =
  | {
      kind: 'rotated';
      userId: string;
      email: string;
      role: User['role'];
      tokenVersion: number;
      refresh: IssuedRefreshToken;
    }
  | { kind: 'invalid' };

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function newOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Opaque refresh tokens with rotation and reuse detection. Presenting a token
 * that was already rotated or revoked is treated as theft and revokes every
 * token of its family.
 */
@Injectable()
export class RefreshTokenService {
  constructor(private readonly dataSource: DataSource) {}

  async issue(
    userId: string,
    tokenVersion: number,
  ): Promise<IssuedRefreshToken> {
    return this.insert(this.dataSource.manager, {
      userId,
      familyId: randomUUID(),
      tokenVersion,
    });
  }

  async rotate(presentedToken: string): Promise<RotationResult> {
    const tokenHash = hashRefreshToken(presentedToken);
    return this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(RefreshToken, {
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) {
        return { kind: 'invalid' } as const;
      }
      const now = new Date();
      if (current.revokedAt) {
        // Reuse: either an attacker or a stale client replayed a spent token.
        await this.revokeFamilyIn(manager, current.familyId, now);
        return { kind: 'invalid' } as const;
      }
      const user = await manager.findOneBy(User, { id: current.userId });
      if (
        current.expiresAt <= now ||
        !user ||
        user.tokenVersion !== current.tokenVersion
      ) {
        await this.revokeFamilyIn(manager, current.familyId, now);
        return { kind: 'invalid' } as const;
      }

      const refresh = await this.insert(manager, {
        userId: current.userId,
        familyId: current.familyId,
        tokenVersion: current.tokenVersion,
      });
      current.revokedAt = now;
      current.replacedById = refresh.id;
      await manager.save(current);
      return {
        kind: 'rotated',
        userId: user.id,
        email: user.email,
        role: user.role,
        tokenVersion: user.tokenVersion,
        refresh: { token: refresh.token, expiresAt: refresh.expiresAt },
      } as const;
    });
  }

  /** Revokes every refresh token of the user (logout, password change). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.dataSource.manager.update(
      RefreshToken,
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  /** Housekeeping: expired tokens can no longer be replayed. */
  async deleteExpired(now: Date = new Date()): Promise<number> {
    const result = await this.dataSource.manager.delete(RefreshToken, {
      expiresAt: LessThan(now),
    });
    return result.affected ?? 0;
  }

  private async insert(
    manager: DataSource['manager'],
    input: { userId: string; familyId: string; tokenVersion: number },
  ): Promise<IssuedRefreshToken & { id: string }> {
    const token = newOpaqueToken();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
    const id = randomUUID();
    await manager.insert(RefreshToken, {
      id,
      userId: input.userId,
      familyId: input.familyId,
      tokenHash: hashRefreshToken(token),
      tokenVersion: input.tokenVersion,
      expiresAt,
      revokedAt: null,
      replacedById: null,
    });
    return { id, token, expiresAt };
  }

  private async revokeFamilyIn(
    manager: DataSource['manager'],
    familyId: string,
    at: Date,
  ): Promise<void> {
    await manager.update(
      RefreshToken,
      { familyId, revokedAt: IsNull() },
      { revokedAt: at },
    );
  }
}
