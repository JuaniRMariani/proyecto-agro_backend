import type { MigrationInterface, QueryRunner } from 'typeorm';

/** bcrypt hash of a random throwaway value; matches no password. */
const UNUSABLE_PASSWORD_HASH =
  '$2b$10$65kWR2LyLNrTKaq8hP.LWO1BrqFFXhaLkEY3pGtzi8KIFbPweNgD6';

/**
 * Sign in with Google: accounts created with Google have no password, and
 * every account can be linked to one Google account (its stable `sub`).
 */
export class AddGoogleSignIn1787090007000 implements MigrationInterface {
  name = 'AddGoogleSignIn1787090007000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ALTER COLUMN "password" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD "googleSub" character varying(255)`,
    );
    await queryRunner.query(
      `ALTER TABLE "user" ADD CONSTRAINT "UQ_user_googleSub" UNIQUE ("googleSub")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" DROP CONSTRAINT "UQ_user_googleSub"`,
    );
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "googleSub"`);
    // Google-only accounts keep working through password reset.
    await queryRunner.query(
      `UPDATE "user" SET "password" = $1 WHERE "password" IS NULL`,
      [UNUSABLE_PASSWORD_HASH],
    );
    await queryRunner.query(
      `ALTER TABLE "user" ALTER COLUMN "password" SET NOT NULL`,
    );
  }
}
