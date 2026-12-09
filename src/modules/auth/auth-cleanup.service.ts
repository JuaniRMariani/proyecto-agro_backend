import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { PasswordResetChallenge } from './password-reset/password-reset-challenge.entity';
import { RefreshTokenService } from './session/refresh-token.service';

/** Daily housekeeping of short-lived authentication records. */
@Injectable()
export class AuthCleanupService {
  private readonly logger = new Logger(AuthCleanupService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly refreshTokens: RefreshTokenService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'auth-cleanup' })
  async run(): Promise<void> {
    try {
      const now = new Date();
      const challenges = await this.deleteStaleResetChallenges(now);
      const tokens = await this.refreshTokens.deleteExpired(now);
      this.logger.log(
        `Removed ${challenges} password reset challenges and ${tokens} refresh tokens`,
      );
    } catch (error) {
      this.logger.error(
        'Auth cleanup failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Deletes challenges that were used, or whose code has expired and that
   * hold no still-valid reset token.
   */
  async deleteStaleResetChallenges(now: Date): Promise<number> {
    const result = await this.dataSource
      .createQueryBuilder()
      .delete()
      .from(PasswordResetChallenge)
      .where('"consumedAt" IS NOT NULL')
      .orWhere(
        '("expiresAt" <= :now AND ("resetTokenExpiresAt" IS NULL OR "resetTokenExpiresAt" <= :now))',
        { now },
      )
      .execute();
    return result.affected ?? 0;
  }
}
