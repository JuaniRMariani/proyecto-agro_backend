import { join } from 'path';
import { DataSource } from 'typeorm';
import { applyE2eEnv, e2eDatabaseUrl } from './e2e-env';

/** Rebuilds the schema from the real migrations before the suite runs. */
export default async function globalSetup(): Promise<void> {
  applyE2eEnv();
  const dataSource = new DataSource({
    type: 'postgres',
    url: e2eDatabaseUrl(),
    ssl: false,
    migrations: [
      join(
        __dirname,
        '..',
        '..',
        'src',
        'database',
        'migrations',
        '[0-9]*-*.ts',
      ),
    ],
  });
  await dataSource.initialize();
  try {
    await dataSource.dropDatabase();
    await dataSource.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
    await dataSource.runMigrations({ transaction: 'each' });
  } finally {
    await dataSource.destroy();
  }
}
