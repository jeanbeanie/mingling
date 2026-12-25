import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { App } from './App';
import { APP_VERSION } from './version';
import pkg from '../../../package.json';

const BASE = 'https://api.test';
const HEALTH = 'https://api.test/api/v1/health';

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('HealthBadge through App', () => {
  it('shows the checking state while the request is pending', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.withResolvers<Response>().promise),
    );
    render(<App apiBaseUrl={BASE} />);
    expect(screen.getByRole('status')).toHaveTextContent('Checking the API');
  });

  it('shows healthy and calls the health route when the body matches', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: 'ok', version: '0.1.0' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<App apiBaseUrl={BASE} />);
    expect(await screen.findByText('API is healthy')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(HEALTH, expect.anything());
  });

  it('shows unreachable when the request rejects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    render(<App apiBaseUrl={BASE} />);
    expect(await screen.findByText('API is unreachable')).toBeInTheDocument();
  });

  it('shows unreachable on an HTTP 500 answer', async () => {
    const body = { status: 'ok', version: '0.1.0' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(body, { status: 500 })),
    );
    render(<App apiBaseUrl={BASE} />);
    expect(await screen.findByText('API is unreachable')).toBeInTheDocument();
  });

  it('shows unreachable for HTML or a body that does not match the schema', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<!doctype html><html></html>', { status: 200 })),
    );
    const { unmount } = render(<App apiBaseUrl={BASE} />);
    expect(await screen.findByText('API is unreachable')).toBeInTheDocument();
    unmount();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ status: 'down' })),
    );
    render(<App apiBaseUrl={BASE} />);
    expect(await screen.findByText('API is unreachable')).toBeInTheDocument();
  });

  it('shows unreachable when the request never answers within 5 seconds', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        const { promise, reject } = Promise.withResolvers<Response>();
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
        return promise;
      }),
    );
    render(<App apiBaseUrl={BASE} />);
    expect(screen.getByRole('status')).toHaveTextContent('Checking the API');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('API is unreachable');
  });

  it('shows the root package version in the footer', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.withResolvers<Response>().promise),
    );
    render(<App apiBaseUrl={BASE} />);
    expect(APP_VERSION).toBe(pkg.version);
    expect(screen.getByText(`v${pkg.version}`)).toBeInTheDocument();
  });
});
