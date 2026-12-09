import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Login lowercases and trims the email, so accounts stored with another
 * casing could never sign in. Rows whose normalized form would collide with
 * another account are left untouched.
 */
export class NormalizeUserEmails1787090002000 implements MigrationInterface {
  name = 'NormalizeUserEmails1787090002000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "user" u
      SET "email" = lower(btrim(u."email"))
      WHERE u."email" <> lower(btrim(u."email"))
        AND NOT EXISTS (
          SELECT 1 FROM "user" o
          WHERE o."id" <> u."id"
            AND lower(btrim(o."email")) = lower(btrim(u."email"))
        )
    `);
  }

  async down(): Promise<void> {
    // The original casing is not recoverable; normalized emails stay valid.
  }
}
