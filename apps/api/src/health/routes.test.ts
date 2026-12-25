import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { healthResponseSchema } from '@mingling/shared';
import { createApp } from '../app.js';

let server: Server;
let base: string;

beforeAll(async () => {
  server = createApp({ webOrigin: 'http://localhost:5173' }).listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe('GET /api/v1/health', () => {
  it('returns ok with the version from the root package.json', async () => {
    const rootPackage = z
      .object({ version: z.string() })
      .parse(
        JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')),
      );
    const rootVersion = rootPackage.version;

    const res = await fetch(`${base}/api/v1/health`);

    expect(res.status).toBe(200);
    const body = healthResponseSchema.parse(await res.json());
    expect(body).toEqual({ status: 'ok', version: rootVersion });
  });
});

describe('routing', () => {
  it('mounts routes only under /api/v1', async () => {
    for (const path of ['/health', '/api/health']) {
      const res = await fetch(`${base}${path}`);
      expect(res.status, path).toBe(404);
    }
  });

  it('answers unknown routes with the standard error shape', async () => {
    const res = await fetch(`${base}/api/v1/nope`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } });
  });
});
