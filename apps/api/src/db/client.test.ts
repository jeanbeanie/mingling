import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTempDatabase } from '../test/temp-database.js';
import { createPool } from './client.js';

describe('createPool', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports a lost idle connection instead of crashing the process', async () => {
    await withTempDatabase(async (url) => {
      const pool = createPool(url);
      try {
        // Leaves one client idle in the pool, the state a server restart leaves behind
        await pool.query('SELECT 1');
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const database = new URL(url).pathname.slice(1);
        const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
        await admin.connect();
        try {
          await admin.query(
            'SELECT pg_terminate_backend(pid) FROM pg_stat_activity ' +
              'WHERE datname = $1 AND pid <> pg_backend_pid()',
            [database],
          );
        } finally {
          await admin.end();
        }

        await vi.waitFor(() => expect(spy).toHaveBeenCalled());
        expect(spy.mock.calls[0]).toEqual([
          'Postgres pool error:',
          expect.stringContaining('terminating connection due to administrator command'),
        ]);
      } finally {
        await pool.end();
      }
    });
  });
});
