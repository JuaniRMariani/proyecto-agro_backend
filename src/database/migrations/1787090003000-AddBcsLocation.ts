import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The mobile client records where each analysis was taken. */
export class AddBcsLocation1787090003000 implements MigrationInterface {
  name = 'AddBcsLocation1787090003000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "body_condition_scores" ADD "location" character varying(255)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "body_condition_scores" DROP COLUMN "location"`,
    );
  }
}
