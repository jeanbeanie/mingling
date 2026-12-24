import { sql, type Generated } from 'kysely';
import { describe, expect, it } from 'vitest';
import { createDb, createPool } from './client.js';
import { runMigrations } from './migrate.js';
import { withTempDatabase } from '../test/temp-database.js';

const REAL_MIGRATIONS = new URL('../../migrations', import.meta.url).pathname;

// Launch area centre (ZIP 80231) from the design doc.
const CENTER = { lat: 39.67932, lng: -104.88433 };

type ProbeDatabase = {
  geo_probe: { id: Generated<number>; name: string; location: unknown };
};

// Proves Kysely handles the radius query the nearby map will use: a `geography` column, a point
// built with ST_MakePoint and an `ST_DWithin` filter in metres. If this stops working, reopen the
// database access decision in the design doc (6.21) before building on it.
describe('Kysely with PostGIS', () => {
  it('finds only the points inside a radius, nearest first, with distances in metres', async () => {
    await withTempDatabase(async (url) => {
      const pool = createPool(url);
      try {
        await runMigrations(pool, REAL_MIGRATIONS);
        const db = createDb(pool).withTables<ProbeDatabase>();

        await sql`CREATE TABLE geo_probe (
          id serial PRIMARY KEY,
          name text NOT NULL,
          location geography(Point, 4326) NOT NULL
        )`.execute(db);
        await sql`CREATE INDEX geo_probe_location_idx ON geo_probe USING gist (location)`.execute(
          db,
        );

        const point = (lat: number, lng: number) =>
          sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
        // About 0, 1.1 km, 3.3 km and 11 km north of the centre, plus Boulder (far away).
        const rows = [
          { name: 'centre', lat: CENTER.lat },
          { name: '1km', lat: CENTER.lat + 0.01 },
          { name: '3km', lat: CENTER.lat + 0.03 },
          { name: '11km', lat: CENTER.lat + 0.1 },
        ];
        for (const r of rows) {
          await db
            .insertInto('geo_probe')
            .values({ name: r.name, location: point(r.lat, CENTER.lng) })
            .execute();
        }
        await db
          .insertInto('geo_probe')
          .values({ name: 'boulder', location: point(40.015, -105.2705) })
          .execute();

        const center = point(CENTER.lat, CENTER.lng);
        const found = await db
          .selectFrom('geo_probe')
          .select(['name', sql<number>`ST_Distance(location, ${center})`.as('distance_m')])
          .where(sql<boolean>`ST_DWithin(location, ${center}, ${5000})`)
          .orderBy('distance_m')
          .execute();

        expect(found.map((r) => r.name)).toEqual(['centre', '1km', '3km']);
        expect(found[0]!.distance_m).toBeLessThan(1);
        expect(found[1]!.distance_m).toBeGreaterThan(1000);
        expect(found[1]!.distance_m).toBeLessThan(1200);
        expect(found[2]!.distance_m).toBeLessThan(5000);
      } finally {
        await pool.end();
      }
    });
  });
});
