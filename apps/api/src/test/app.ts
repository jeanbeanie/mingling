import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import type { Kysely } from 'kysely';
import type { Config } from '../config.js';
import { createDb, createPool, type Database } from '../db/client.js';

// Plain config for tests, the real one reads the environment which tests should not depend on
export function testConfig(overrides?: Partial<Config>): Config {
  return {
    port: 0,
    webOrigin: 'http://localhost:5173',
    databaseUrl: 'postgres://unused',
    cookieDomain: undefined,
    ...overrides,
  };
}

// For tests that never query. Pools connect lazily, so this never opens a socket
export function offlineDb(): Kysely<Database> {
  return createDb(createPool('postgres://unused'));
}

// Listens on a random local port so tests can run in parallel without clashing
export async function startServer(app: Express): Promise<{ base: string; close(): Promise<void> }> {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    // close waits for open connections to finish, so callers can await it safely
    close: () =>
      new Promise<void>((done, fail) => {
        server.close((error) => (error ? fail(error) : done()));
      }),
  };
}
