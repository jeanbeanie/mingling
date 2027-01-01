import type { Server } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, onError, parseWith } from './errors.js';

const errorBody = z.object({
  error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }),
});

const app = express();
app.disable('x-powered-by');
app.use(express.json());
app.post('/echo', (req, res) => {
  res.json({ ok: true, body: req.body });
});
app.post('/api-error', () => {
  throw new ApiError(409, 'x', 'y', { a: 1 });
});
app.post('/boom', async () => {
  throw new Error('secret');
});
app.post('/http-error', () => {
  throw Object.assign(new Error('nope'), { status: 404, type: 'x' });
});
app.use(onError);

let server: Server;
let base: string;

beforeAll(async () => {
  server = app.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function postJson(path: string, body: string, contentType = 'application/json') {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });
}

describe('body parser errors', () => {
  it('answers bad JSON with 400 invalid_json and logs nothing', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await postJson('/echo', '{bad');

    expect(res.status).toBe(400);
    expect(errorBody.parse(await res.json()).error.code).toBe('invalid_json');
    expect(spy).not.toHaveBeenCalled();
  });

  it('answers a body over the default limit with 413 payload_too_large', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const big = `{"x":"${'a'.repeat(200 * 1024)}"}`;

    const res = await postJson('/echo', big);

    expect(res.status).toBe(413);
    expect(errorBody.parse(await res.json()).error.code).toBe('payload_too_large');
    expect(spy).not.toHaveBeenCalled();
  });

  it('answers a non UTF-8 charset with 415 unsupported_media_type', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await postJson('/echo', '{}', 'application/json; charset=latin1');

    expect(res.status).toBe(415);
    expect(errorBody.parse(await res.json()).error.code).toBe('unsupported_media_type');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('route errors', () => {
  it('keeps the status, code, message and details of an ApiError', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await postJson('/api-error', '{}');

    expect(res.status).toBe(409);
    expect(errorBody.parse(await res.json())).toEqual({
      error: { code: 'x', message: 'y', details: { a: 1 } },
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('answers a plain error with 500 internal, logs it once and hides the message', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await postJson('/boom', '{}');
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(errorBody.parse(JSON.parse(text)).error.code).toBe('internal');
    expect(text).not.toContain('secret');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('keeps the status of an http-errors style error with code bad_request', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await postJson('/http-error', '{}');

    expect(res.status).toBe(404);
    expect(errorBody.parse(await res.json()).error.code).toBe('bad_request');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('parseWith', () => {
  const schema = z.object({
    name: z.string(),
    address: z.object({ city: z.string() }),
  });

  it('returns the parsed value for a valid input', () => {
    expect(parseWith(schema, { name: 'Ann', address: { city: 'Oslo' } })).toEqual({
      name: 'Ann',
      address: { city: 'Oslo' },
    });
  });

  it('throws a 400 validation_failed ApiError with one detail per issue', () => {
    let caught: unknown;
    try {
      parseWith(schema, { name: 1, address: {} });
    } catch (err) {
      caught = err;
    }

    if (!(caught instanceof ApiError)) throw new Error('expected an ApiError');
    expect(caught.status).toBe(400);
    expect(caught.code).toBe('validation_failed');
    expect(caught.details).toEqual([
      expect.objectContaining({ path: 'name' }),
      expect.objectContaining({ path: 'address.city' }),
    ]);
  });
});
