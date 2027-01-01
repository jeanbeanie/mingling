import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { healthResponseSchema } from '@mingling/shared';
import { createApp } from './app.js';
import { offlineDb, startServer, testConfig } from './test/app.js';

const WEB_ORIGIN = 'http://localhost:5173';
const errorBody = z.object({ error: z.object({ code: z.string() }) });
const db = offlineDb();

let base: string;
let stop: () => Promise<void>;

beforeAll(async () => {
  const started = await startServer(
    createApp({ config: testConfig({ webOrigin: WEB_ORIGIN }), db }),
  );
  base = started.base;
  stop = started.close;
});

afterAll(async () => {
  await stop();
  await db.destroy();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CORS for the web origin', () => {
  it('allows the web origin without credentials', async () => {
    const res = await fetch(`${base}/api/v1/health`, { headers: { Origin: WEB_ORIGIN } });

    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
    expect(res.headers.get('vary')).toContain('Origin');
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('does not allow other origins but still answers the request', async () => {
    const res = await fetch(`${base}/api/v1/health`, {
      headers: { Origin: 'https://evil.example' },
    });

    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(healthResponseSchema.parse(await res.json()).status).toBe('ok');
  });

  it('sends no allow origin header to a request without an Origin', async () => {
    const res = await fetch(`${base}/api/v1/health`);

    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('sends the header on unknown routes too', async () => {
    const res = await fetch(`${base}/api/v1/nope`, { headers: { Origin: WEB_ORIGIN } });

    expect(res.status).toBe(404);
    expect(res.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
  });

  it('sends the header on the error handler answer, not the not found answer', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await fetch(`${base}/api/v1/health`, {
      method: 'POST',
      headers: { Origin: WEB_ORIGIN, 'Content-Type': 'application/json' },
      body: '{bad',
    });

    expect(res.status).toBe(400);
    expect(res.headers.get('access-control-allow-origin')).toBe(WEB_ORIGIN);
    const error = errorBody.parse(await res.json()).error;
    expect(error.code).toBe('invalid_json');
    expect(spy).not.toHaveBeenCalled();
  });
});
