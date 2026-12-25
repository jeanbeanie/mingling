import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';

/**
 * Tables are added to this interface as migrations create them. PostGIS values are written and
 * read with raw `sql` fragments, because Kysely has no native `geography` type.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Database {}

export function createPool(databaseUrl: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  // An idle client can lose its connection, for example when the database restarts or is dropped;
  // without a listener, pg-pool re-emits that error and Node throws it as an uncaught exception
  pool.on('error', (error) => {
    console.error('Postgres pool error:', error.message);
  });
  return pool;
}

export function createDb(pool: pg.Pool): Kysely<Database> {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
