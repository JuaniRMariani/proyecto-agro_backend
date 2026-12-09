import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A tag number used to be unique across every account, which let any user
 * probe whether a tag existed elsewhere. It is now unique per owner.
 */
export class MakeCowTagUniquePerOwner1787090001000 implements MigrationInterface {
  name = 'MakeCowTagUniquePerOwner1787090001000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cows" DROP CONSTRAINT "UQ_ca4378ed5ff1d9fa27b9b97c77a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "cows" ADD CONSTRAINT "UQ_cows_user_tag_number" UNIQUE ("userId", "tagNumber")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Fails on purpose if two owners already share a tag: those rows cannot
    // be reconciled automatically.
    await queryRunner.query(
      `ALTER TABLE "cows" DROP CONSTRAINT "UQ_cows_user_tag_number"`,
    );
    await queryRunner.query(
      `ALTER TABLE "cows" ADD CONSTRAINT "UQ_ca4378ed5ff1d9fa27b9b97c77a" UNIQUE ("tagNumber")`,
    );
  }
}
