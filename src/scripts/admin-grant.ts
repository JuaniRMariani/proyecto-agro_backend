/**
 * Gives or removes access to the metrics panel.
 *
 *   pnpm run admin:grant -- <email> [grant|revoke]
 *   node dist/scripts/admin-grant.js <email> [grant|revoke]
 */
import { join } from 'path';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildDatabaseSslOptions } from '../database/ssl.config';
import { User } from '../modules/user/user.entity';

async function main(): Promise<void> {
  config();
  const [rawEmail, action = 'grant'] = process.argv
    .slice(2)
    .filter((arg) => arg !== '--');
  const email = rawEmail?.trim().toLowerCase();
  if (!email?.includes('@') || !['grant', 'revoke'].includes(action)) {
    throw new Error('Usage: admin:grant -- <email> [grant|revoke]');
  }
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
    const result = await dataSource.manager.update(
      User,
      { email },
      { isAdmin: action === 'grant' },
    );
    if (!result.affected) {
      throw new Error(`User not found: ${email}`);
    }
    console.log(`${email}: admin ${action === 'grant' ? 'on' : 'off'}`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
