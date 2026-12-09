import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Cow transfers now need the recipient's consent. */
export class AddCowTransferRequests1787090004000 implements MigrationInterface {
  name = 'AddCowTransferRequests1787090004000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "cow_transfer_status_enum" AS ENUM('pending', 'accepted', 'rejected', 'cancelled')`,
    );
    await queryRunner.query(`
      CREATE TABLE "cow_transfer_requests" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "cowId" uuid NOT NULL,
        "fromUserId" uuid NOT NULL,
        "toUserId" uuid NOT NULL,
        "reason" text,
        "status" "cow_transfer_status_enum" NOT NULL DEFAULT 'pending',
        "respondedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cow_transfer_requests" PRIMARY KEY ("id"),
        CONSTRAINT "FK_cow_transfer_requests_cow" FOREIGN KEY ("cowId") REFERENCES "cows"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_cow_transfer_requests_from" FOREIGN KEY ("fromUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_cow_transfer_requests_to" FOREIGN KEY ("toUserId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_cow_transfer_requests_recipient_status" ON "cow_transfer_requests" ("toUserId", "status")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_cow_transfer_requests_pending_cow" ON "cow_transfer_requests" ("cowId") WHERE "status" = 'pending'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_cow_transfer_requests_pending_cow"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_cow_transfer_requests_recipient_status"`,
    );
    await queryRunner.query(`DROP TABLE "cow_transfer_requests"`);
    await queryRunner.query(`DROP TYPE "cow_transfer_status_enum"`);
  }
}
