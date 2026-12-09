import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Refresh families now belong to a client (web cookies or Android body). */
export class AddRefreshTokenClient1787090006000 implements MigrationInterface {
  name = 'AddRefreshTokenClient1787090006000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" ADD "client" character varying(16) NOT NULL DEFAULT 'web'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Android families cannot be represented without the column: drop them.
    await queryRunner.query(
      `DELETE FROM "refresh_tokens" WHERE "client" <> 'web'`,
    );
    await queryRunner.query(
      `ALTER TABLE "refresh_tokens" DROP COLUMN "client"`,
    );
  }
}
