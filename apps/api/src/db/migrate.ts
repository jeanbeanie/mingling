import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type pg from 'pg';

const FILE_NAME = /^(\d{4})_[a-z0-9_]+\.sql$/;

// Any constant works, it only has to be the same in every process that runs migrations.
const ADVISORY_LOCK_KEY = 727_001;

/**
 * Applies the numbered plain SQL files in `dir` that are not recorded yet, in order. Each file runs
 * in its own transaction together with its bookkeeping row, so a failing file leaves nothing behind.
 * Returns the names of the files applied by this call.
 */
export async function runMigrations(pool: pg.Pool, dir: string): Promise<string[]> {
  const files = await listMigrationFiles(dir);

  // One dedicated connection so the advisory lock and the migrations share a session.
  const client = await pool.connect();
  try {
    // Two deploys starting at once must not apply the same migration twice.
    await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          name text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
      const applied = new Set(rows.map((r) => r.name));

      // A recorded migration whose file is gone means this checkout is older than the database.
      const onDisk = new Set(files);
      const missing = [...applied].filter((name) => !onDisk.has(name));
      if (missing.length > 0) {
        throw new Error(`Applied migrations are missing from ${dir}: ${missing.join(', ')}`);
      }

      const ran: string[] = [];
      for (const name of files) {
        if (applied.has(name)) continue;
        const sql = await readFile(path.join(dir, name), 'utf8');
        try {
          await client.query('BEGIN');
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(`Migration ${name} failed: ${reason}`, { cause: error });
        }
        ran.push(name);
      }
      return ran;
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}

async function listMigrationFiles(dir: string): Promise<string[]> {
  const entries = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort();

  const seen = new Map<string, string>();
  for (const name of entries) {
    const match = FILE_NAME.exec(name);
    if (!match) {
      throw new Error(`Bad migration file name "${name}", expected 0001_snake_case_name.sql`);
    }
    const number = match[1]!;
    const other = seen.get(number);
    if (other) throw new Error(`Two migrations share the number ${number}: ${other}, ${name}`);
    seen.set(number, name);
  }
  return entries;
}
