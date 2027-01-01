import type { Insertable, Kysely } from 'kysely';
import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDb, createPool, type Database, type UserTable } from './client.js';
import { runMigrations } from './migrate.js';
import { withTempDatabase } from '../test/temp-database.js';

const REAL_MIGRATIONS = new URL('../../migrations', import.meta.url).pathname;

// Runs the real migrations in a fresh database and hands over a Kysely instance and the pool
async function withSchema(fn: (db: Kysely<Database>, pool: pg.Pool) => Promise<void>) {
  await withTempDatabase(async (url) => {
    const pool = createPool(url);
    try {
      await runMigrations(pool, REAL_MIGRATIONS);
      await fn(createDb(pool), pool);
    } finally {
      await pool.end();
    }
  });
}

// A valid user, each test changes one field so the failing rule is the one under test
function baseUser(overrides: Partial<Insertable<UserTable>> = {}): Insertable<UserTable> {
  return {
    email: 'alice@example.com',
    google_sub: 'sub-alice',
    username: 'alice_1',
    ...overrides,
  };
}

describe('user table constraints', () => {
  it('rejects a username that differs only by case', async () => {
    await withSchema(async (db) => {
      await db
        .insertInto('user')
        .values(baseUser({ username: 'Alice' }))
        .execute();

      await expect(
        db
          .insertInto('user')
          .values(baseUser({ username: 'alice', google_sub: 'sub-other' }))
          .execute(),
      ).rejects.toMatchObject({ constraint: 'user_username_key' });
    });
  });

  it.each([
    ['ab', 'too short'],
    ['a b', 'has a space'],
    ['a'.repeat(25), 'too long'],
  ])('rejects the username %j (%s)', async (username) => {
    await withSchema(async (db) => {
      await expect(
        db.insertInto('user').values(baseUser({ username })).execute(),
      ).rejects.toMatchObject({ constraint: 'user_username_format' });
    });
  });

  it('rejects a pronoun outside the allowed list', async () => {
    await withSchema(async (db) => {
      await expect(
        db
          .insertInto('user')
          .values(baseUser({ pronouns: ['xe/xem'] }))
          .execute(),
      ).rejects.toMatchObject({ constraint: 'user_pronouns_allowed' });
    });
  });

  it('rejects an avatar url that is not https', async () => {
    await withSchema(async (db) => {
      await expect(
        db
          .insertInto('user')
          .values(baseUser({ avatar_url: 'http://x' }))
          .execute(),
      ).rejects.toMatchObject({ constraint: 'user_avatar_url_https' });
    });
  });

  it('rejects a second user with the same google_sub', async () => {
    await withSchema(async (db) => {
      await db.insertInto('user').values(baseUser()).execute();

      await expect(
        db
          .insertInto('user')
          .values(baseUser({ username: 'bob_1' }))
          .execute(),
      ).rejects.toMatchObject({ constraint: 'user_google_sub_key' });
    });
  });

  it('reads a birthdate back as the plain YYYY-MM-DD string', async () => {
    await withSchema(async (db) => {
      const inserted = await db
        .insertInto('user')
        .values(baseUser({ birthdate: '2000-02-29' }))
        .returning('id')
        .executeTakeFirstOrThrow();

      const row = await db
        .selectFrom('user')
        .select('birthdate')
        .where('id', '=', inserted.id)
        .executeTakeFirstOrThrow();

      expect(row.birthdate).toBe('2000-02-29');
    });
  });
});

describe('session table', () => {
  it('removes a user sessions when the user is deleted', async () => {
    await withSchema(async (db, pool) => {
      const user = await db
        .insertInto('user')
        .values(baseUser())
        .returning('id')
        .executeTakeFirstOrThrow();
      await db
        .insertInto('session')
        .values({
          token_hash: Buffer.alloc(32, 1),
          user_id: user.id,
          expires_at: new Date('2030-01-01T00:00:00Z'),
        })
        .execute();

      await db.deleteFrom('user').where('id', '=', user.id).execute();

      const { rows } = await pool.query('SELECT count(*)::int AS n FROM session');
      expect(rows[0].n).toBe(0);
    });
  });
});

describe('tombstone table', () => {
  it('rejects a reason outside banned and underage', async () => {
    await withSchema(async (_db, pool) => {
      await expect(
        pool.query("INSERT INTO tombstone (google_sub, reason) VALUES ('sub-x', 'other')"),
      ).rejects.toMatchObject({ constraint: 'tombstone_reason_allowed' });
    });
  });
});
