import { randomBytes } from 'node:crypto';
import pg from 'pg';

/**
 * Creates a fresh, empty database on the server in DATABASE_URL and returns its URL. Call `drop`
 * when done. Tests get real Postgres without touching the development database
 */
export async function createTempDatabase(): Promise<{ url: string; drop(): Promise<void> }> {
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
  } finally {
    await admin.end();
  }

  const url = new URL(base);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: async () => {
      const dropper = new pg.Client({ connectionString: base });
      await dropper.connect();
      try {
        await dropper.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await dropper.end();
      }
    },
  };
}

/**
 * Creates a temp database, runs `fn` with its connection URL, then drops it
 */
export async function withTempDatabase<T>(fn: (databaseUrl: string) => Promise<T>): Promise<T> {
  const temp = await createTempDatabase();
  try {
    return await fn(temp.url);
  } finally {
    await temp.drop();
  }
}
