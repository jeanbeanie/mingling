import path from 'node:path';
import { createPool } from './client.js';
import { runMigrations } from './migrate.js';

// Used by `pnpm migrate` locally and as Railway's pre-deploy command (`node dist/db/migrate-cli.js`).
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and start the database.');
  process.exit(1);
}

const pool = createPool(databaseUrl);
try {
  const ran = await runMigrations(pool, path.resolve(process.cwd(), 'migrations'));
  console.log(ran.length === 0 ? 'No new migrations' : `Applied: ${ran.join(', ')}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
