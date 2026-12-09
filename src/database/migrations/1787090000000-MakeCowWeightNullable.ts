import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Weight is optional in every DTO, so the column must accept NULL. */
export class MakeCowWeightNullable1787090000000 implements MigrationInterface {
  name = 'MakeCowWeightNullable1787090000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cows" ALTER COLUMN "weight" DROP NOT NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Unknown weights become 0 so the NOT NULL constraint can be restored.
    await queryRunner.query(
      `UPDATE "cows" SET "weight" = 0 WHERE "weight" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "cows" ALTER COLUMN "weight" SET NOT NULL`,
    );
  }
}
