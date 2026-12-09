/**
 * Compiled DataSource for the TypeORM CLI inside the production image:
 *   pnpm migration:run:prod
 *   node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js
 */
import { join } from 'path';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildDatabaseSslOptions } from './ssl.config';

config();

const dataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [join(__dirname, '..', '**', '*.entity.js')],
  migrations: [join(__dirname, 'migrations', '[0-9]*-*.js')],
  ssl: buildDatabaseSslOptions(process.env),
});

export default dataSource;
