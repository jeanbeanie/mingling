import { Kysely, PostgresDialect, type Generated } from 'kysely';
import pg from 'pg';

// keep dates as YYYY-MM-DD, the default turns them into local midnight
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export interface UserTable {
  id: Generated<string>;
  created_at: Generated<Date>;
  email: string;
  google_sub: string;
  username: string | null;
  avatar_url: string | null;
  is_banned: Generated<boolean>;
  birthdate: string | null;
  pronouns: Generated<string[]>;
  terms_accepted_at: Date | null;
  last_moment_created_at: Date | null;
}

export interface SessionTable {
  id: Generated<string>;
  token_hash: Buffer;
  user_id: string;
  created_at: Generated<Date>;
  expires_at: Date;
  rate_window_started_at: Generated<Date>;
  rate_window_count: Generated<number>;
}

export interface TombstoneTable {
  google_sub: string;
  reason: 'banned' | 'underage';
  report_summary: string | null;
  created_at: Generated<Date>;
}

/**
 * Tables are added to this interface as migrations create them. PostGIS values are written and
 * read with raw `sql` fragments, because Kysely has no native `geography` type
 */
export interface Database {
  user: UserTable;
  session: SessionTable;
  tombstone: TombstoneTable;
}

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
