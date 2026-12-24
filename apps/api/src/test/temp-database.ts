import { randomBytes } from 'node:crypto';
import pg from 'pg';

/**
 * Creates a fresh, empty database on the server in DATABASE_URL, runs `fn` with a connection URL
 * for it, then drops it. Tests get real Postgres without touching the development database.
 */
export async function withTempDatabase<T>(fn: (databaseUrl: string) => Promise<T>): Promise<T> {
  const base = process.env.DATABASE_URL;
  if (!base) {
    throw new Error(
      'DATABASE_URL is not set. Start the database with `docker compose up -d db` and copy ' +
        '.env.example to .env (CI sets it directly).',
    );
  }

  const name = `mingling_test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${name}`);
    const url = new URL(base);
    url.pathname = `/${name}`;
    return await fn(url.toString());
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  }
}
