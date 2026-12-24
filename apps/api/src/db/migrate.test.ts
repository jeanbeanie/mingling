import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPool } from './client.js';
import { runMigrations } from './migrate.js';
import { withTempDatabase } from '../test/temp-database.js';

const REAL_MIGRATIONS = new URL('../../migrations', import.meta.url).pathname;

async function withMigrationDir<T>(
  files: Record<string, string>,
  fn: (dir: string) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'mingling-migrations-'));
  try {
    for (const [name, sql] of Object.entries(files)) await writeFile(path.join(dir, name), sql);
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('runMigrations', () => {
  it('applies the real migrations once and enables PostGIS', async () => {
    await withTempDatabase(async (url) => {
      const pool = createPool(url);
      try {
        const first = await runMigrations(pool, REAL_MIGRATIONS);
        const second = await runMigrations(pool, REAL_MIGRATIONS);
        const { rows } = await pool.query("SELECT postgis_version() AS v, 'ok' AS ok");

        expect(first).toContain('0001_enable_postgis.sql');
        expect(second).toEqual([]);
        expect(rows[0].ok).toBe('ok');
      } finally {
        await pool.end();
      }
    });
  });

  it('applies files in numeric order and only the new ones on a later run', async () => {
    await withTempDatabase(async (url) => {
      const pool = createPool(url);
      try {
        await withMigrationDir(
          {
            '0002_second.sql': 'INSERT INTO log VALUES (2);',
            '0001_first.sql': 'CREATE TABLE log (n int);\nINSERT INTO log VALUES (1);',
          },
          async (dir) => {
            expect(await runMigrations(pool, dir)).toEqual(['0001_first.sql', '0002_second.sql']);

            await writeFile(path.join(dir, '0003_third.sql'), 'INSERT INTO log VALUES (3);');
            expect(await runMigrations(pool, dir)).toEqual(['0003_third.sql']);

            const { rows } = await pool.query('SELECT n FROM log ORDER BY n');
            expect(rows.map((r) => r.n)).toEqual([1, 2, 3]);
          },
        );
      } finally {
        await pool.end();
      }
    });
  });

  it('rolls back a failing file completely and does not record it', async () => {
    await withTempDatabase(async (url) => {
      const pool = createPool(url);
      try {
        await withMigrationDir(
          { '0001_bad.sql': 'CREATE TABLE half_done (n int);\nSELECT 1/0;' },
          async (dir) => {
            await expect(runMigrations(pool, dir)).rejects.toThrow(/0001_bad\.sql failed/);

            const table = await pool.query("SELECT to_regclass('half_done') AS t");
            const recorded = await pool.query('SELECT name FROM schema_migrations');
            expect(table.rows[0].t).toBeNull();
            expect(recorded.rows).toEqual([]);
          },
        );
      } finally {
        await pool.end();
      }
    });
  });

  it('rejects badly named files and duplicate numbers before running anything', async () => {
    await withTempDatabase(async (url) => {
      const pool = createPool(url);
      try {
        await withMigrationDir({ 'create-users.sql': 'SELECT 1;' }, async (dir) => {
          await expect(runMigrations(pool, dir)).rejects.toThrow(/Bad migration file name/);
        });
        await withMigrationDir(
          { '0001_a.sql': 'SELECT 1;', '0001_b.sql': 'SELECT 1;' },
          async (dir) => {
            await expect(runMigrations(pool, dir)).rejects.toThrow(/share the number 0001/);
          },
        );
      } finally {
        await pool.end();
      }
    });
  });

  it('refuses to run when an applied migration file is missing from the folder', async () => {
    await withTempDatabase(async (url) => {
      const pool = createPool(url);
      try {
        await withMigrationDir({ '0001_first.sql': 'SELECT 1;' }, async (dir) => {
          await runMigrations(pool, dir);
        });
        await withMigrationDir({ '0002_other.sql': 'SELECT 1;' }, async (dir) => {
          await expect(runMigrations(pool, dir)).rejects.toThrow(/missing from/);
        });
      } finally {
        await pool.end();
      }
    });
  });
});
