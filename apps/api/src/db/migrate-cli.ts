import { fileURLToPath } from 'node:url';
import { createPool } from './client.js';
import { runMigrations } from './migrate.js';

// Used by `pnpm migrate` locally and as Railway's pre-deploy command
// (`node dist/db/migrate-cli.js`). The migrations folder is found from this file's location,
// so the CLI works from any working directory. src/db/ (dev) and dist/db/ (image) both sit
// two levels below the folder that holds migrations/.
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and start the database.');
  process.exit(1);
}

const pool = createPool(databaseUrl);
try {
  const migrationsDir = fileURLToPath(new URL('../../migrations', import.meta.url));
  const ran = await runMigrations(pool, migrationsDir);
  console.log(ran.length === 0 ? 'No new migrations' : `Applied: ${ran.join(', ')}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
