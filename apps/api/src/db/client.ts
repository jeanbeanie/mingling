import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';

/**
 * Tables are added to this interface as migrations create them. PostGIS values are written and
 * read with raw `sql` fragments, because Kysely has no native `geography` type.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Database {}

export function createPool(databaseUrl: string): pg.Pool {
  return new pg.Pool({ connectionString: databaseUrl });
}

export function createDb(pool: pg.Pool): Kysely<Database> {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
