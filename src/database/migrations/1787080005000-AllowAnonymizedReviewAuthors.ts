import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lets account deletion keep the reviews a professional wrote for other
 * producers by detaching (anonymizing) the author instead of failing.
 */
export class AllowAnonymizedReviewAuthors1787080005000 implements MigrationInterface {
  name = 'AllowAnonymizedReviewAuthors1787080005000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "professional_reviews" DROP CONSTRAINT "FK_professional_reviews_author"`,
    );
    await queryRunner.query(
      `ALTER TABLE "professional_reviews" ALTER COLUMN "authorProfessionalId" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "professional_reviews" ADD CONSTRAINT "FK_professional_reviews_author" FOREIGN KEY ("authorProfessionalId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Fails on purpose if anonymized reviews exist: they cannot regain an author.
    await queryRunner.query(
      `ALTER TABLE "professional_reviews" DROP CONSTRAINT "FK_professional_reviews_author"`,
    );
    await queryRunner.query(
      `ALTER TABLE "professional_reviews" ALTER COLUMN "authorProfessionalId" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "professional_reviews" ADD CONSTRAINT "FK_professional_reviews_author" FOREIGN KEY ("authorProfessionalId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }
}
