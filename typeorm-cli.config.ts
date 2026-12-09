// typeorm-cli.config.ts
import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { buildDatabaseSslOptions } from './src/database/ssl.config';

config(); // Carga las variables del .env

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: ['src/**/*.entity.ts'],
  migrations: ['src/database/migrations/[0-9]*-*.ts'],
  // Verifies the server certificate (Neon uses publicly trusted certs).
  ssl: buildDatabaseSslOptions(process.env),
});
