import type { MigrationInterface, QueryRunner } from 'typeorm';

/** People who asked on the website to try the app before its launch. */
export class AddEarlyAccessRequests1787090009000 implements MigrationInterface {
  name = 'AddEarlyAccessRequests1787090009000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "early_access_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" character varying(254) NOT NULL,
        "wantsToTest" boolean NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_early_access_requests" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_early_access_requests_email" UNIQUE ("email")
      )`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "early_access_requests"`);
  }
}
