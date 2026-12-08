/**
 * Manual approval of professional verification requests.
 *
 *   pnpm run professional:approve -- <email> [approve|reject]
 *   node dist/scripts/professional-approve.js <email> [approve|reject]
 */
import { join } from 'path';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildDatabaseSslOptions } from '../database/ssl.config';
import {
  applyProfessionalVerificationDecision,
  parseDecisionArgs,
} from '../modules/user/professional-verification/professional-verification.decision';

async function main(): Promise<void> {
  config();
  const { email, decision } = parseDecisionArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is required');
  }
  const dataSource = new DataSource({
    type: 'postgres',
    url,
    entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
    ssl: buildDatabaseSslOptions(process.env),
  });
  await dataSource.initialize();
  try {
    const result = await dataSource.transaction((manager) =>
      applyProfessionalVerificationDecision(manager, email, decision),
    );
    console.log(
      `${result.decision === 'approve' ? 'Approved' : 'Rejected'} ${result.email} ` +
        `(license ${result.licenseNumber}): role ${result.previousRole} -> ${result.role}`,
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
