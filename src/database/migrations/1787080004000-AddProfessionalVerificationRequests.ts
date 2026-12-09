import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProfessionalVerificationRequests1787080004000 implements MigrationInterface {
  name = 'AddProfessionalVerificationRequests1787080004000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."professional_verification_status_enum" AS ENUM('pending', 'approved', 'rejected')`,
    );
    await queryRunner.query(
      `CREATE TABLE "professional_verification_requests" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "requestedRole" "public"."user_account_role_enum" NOT NULL,
        "licenseNumber" character varying(50) NOT NULL,
        "notes" character varying(500),
        "status" "public"."professional_verification_status_enum" NOT NULL DEFAULT 'pending',
        "reviewedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_professional_verification_requests_user" UNIQUE ("userId"),
        CONSTRAINT "PK_professional_verification_requests" PRIMARY KEY ("id"),
        CONSTRAINT "FK_professional_verification_requests_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "professional_verification_requests"`);
    await queryRunner.query(
      `DROP TYPE "public"."professional_verification_status_enum"`,
    );
  }
}
