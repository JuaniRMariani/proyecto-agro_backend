import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { DataSource, EntityManager, IsNull, LessThan, Not } from 'typeorm';
import { User } from '../../user/user.entity';
import {
  REFRESH_REUSE_GRACE_MS,
  refreshTtlSeconds,
  type SessionClient,
} from '../auth.constants';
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
    client: SessionClient = 'web',
  ): Promise<IssuedRefreshToken> {
    return this.insert(this.dataSource.manager, {
      client,
      userId,
      familyId: randomUUID(),
      tokenVersion,
    });
  }

  async rotate(
    presentedToken: string,
    client: SessionClient = 'web',
  ): Promise<RotationResult> {
    const tokenHash = hashRefreshToken(presentedToken);
    return this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(RefreshToken, {
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' },
      });
      // A token only works in the mode of the client that received it.
      if (!current || current.client !== client) {
        return { kind: 'invalid' } as const;
      }
      const now = new Date();
      let usedGrace = false;
      if (current.revokedAt) {
        usedGrace = await this.mayUseGrace(manager, current, now);
        if (!usedGrace) {
          // Reuse: either an attacker or a stale client replayed a spent token.
          await this.revokeFamilyIn(manager, current.familyId, now);
          return { kind: 'invalid' } as const;
        }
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
        client: current.client,
        userId: current.userId,
        familyId: current.familyId,
        tokenVersion: current.tokenVersion,
      });
      if (usedGrace) {
        // The older sibling stays valid until it expires; this spent token
        // can never use its single grace again.
        current.graceUsedAt = now;
      } else {
        current.revokedAt = now;
        current.replacedById = refresh.id;
      }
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

  /**
   * A spent token may be replayed once, within the grace window, only while
   * its family is intact: not revoked (logout/revocation leaves a revoked row
   * without a successor), the direct successor still live, and the grace not
   * yet used.
   */
  private async mayUseGrace(
    manager: EntityManager,
    spent: RefreshToken,
    now: Date,
  ): Promise<boolean> {
    if (
      !spent.revokedAt ||
      !spent.replacedById ||
      spent.graceUsedAt !== null ||
      now.getTime() - spent.revokedAt.getTime() >= REFRESH_REUSE_GRACE_MS
    ) {
      return false;
    }
    const familyRevoked = await manager.existsBy(RefreshToken, {
      familyId: spent.familyId,
      revokedAt: Not(IsNull()),
      replacedById: IsNull(),
    });
    if (familyRevoked) return false;
    const successor = await manager.findOneBy(RefreshToken, {
      id: spent.replacedById,
    });
    return (
      successor !== null &&
      successor.revokedAt === null &&
      successor.expiresAt > now
    );
  }

  /** Revokes the whole family of a presented token. False if unknown. */
  async revokeFamilyOfToken(
    presentedToken: string,
    client: SessionClient = 'web',
  ): Promise<boolean> {
    const row = await this.dataSource.manager.findOneBy(RefreshToken, {
      tokenHash: hashRefreshToken(presentedToken),
    });
    if (!row || row.client !== client) return false;
    await this.revokeFamilyIn(
      this.dataSource.manager,
      row.familyId,
      new Date(),
    );
    return true;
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
    input: {
      userId: string;
      familyId: string;
      tokenVersion: number;
      client: SessionClient;
    },
  ): Promise<IssuedRefreshToken & { id: string }> {
    const token = newOpaqueToken();
    const expiresAt = new Date(
      Date.now() + refreshTtlSeconds(input.client) * 1000,
    );
    const id = randomUUID();
    await manager.insert(RefreshToken, {
      id,
      userId: input.userId,
      familyId: input.familyId,
      client: input.client,
      tokenHash: hashRefreshToken(token),
      tokenVersion: input.tokenVersion,
      expiresAt,
      revokedAt: null,
      replacedById: null,
      graceUsedAt: null,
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
