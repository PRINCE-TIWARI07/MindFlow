/**
 * The provider HTTP layer: timeouts, rate limits and retries.
 *
 * These tests use a local HTTP server so they are deterministic and never
 * depend on a real catalogue.
 */

import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  backoffMs,
  fetchJson,
  parseRetryAfter,
  ProviderError,
} from '../src/providers/http.js';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

let server: Server;
let base = '';
let handler: Handler = (_req, res) => res.end('{}');
let requests = 0;

before(async () => {
  server = createServer((req, res) => {
    requests += 1;
    handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
});

beforeEach(() => {
  requests = 0;
  handler = (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  };
});

function json(res: ServerResponse, status: number, body: unknown, headers = {}): void {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

describe('provider http — retry-after parsing', () => {
  it('reads a delay in seconds', () => {
    assert.equal(parseRetryAfter('2'), 2000);
  });

  it('reads an HTTP date', () => {
    const future = new Date(Date.now() + 5000).toUTCString();
    const value = parseRetryAfter(future);
    assert.ok(value !== null && value > 3000 && value <= 5000);
  });

  it('returns null for a missing or unreadable header', () => {
    assert.equal(parseRetryAfter(null), null);
    assert.equal(parseRetryAfter('not-a-date'), null);
  });

  it('honours retry-after in the backoff', () => {
    assert.equal(backoffMs(3, 1500), 1500);
  });

  it('grows the backoff exponentially but stays bounded', () => {
    assert.ok(backoffMs(0, null) >= 350);
    assert.ok(backoffMs(5, null) <= 8000);
  });
});

describe('provider http — retries', () => {
  it('waits out a rate limit and succeeds', async () => {
    let calls = 0;
    handler = (_req, res) => {
      calls += 1;
      if (calls === 1) return json(res, 429, { error: 'slow down' }, { 'Retry-After': '0' });
      json(res, 200, { ok: true });
    };

    const data = await fetchJson<{ ok: boolean }>(`${base}/rate`, {
      provider: 'test',
      retries: 2,
    });

    assert.equal(data.ok, true);
    assert.equal(calls, 2);
    assert.equal(requests, 2);
  });

  it('retries a 5xx', async () => {
    let calls = 0;
    handler = (_req, res) => {
      calls += 1;
      if (calls < 3) return json(res, 503, { error: 'unavailable' });
      json(res, 200, { ok: true });
    };

    const data = await fetchJson<{ ok: boolean }>(`${base}/down`, {
      provider: 'test',
      retries: 2,
    });

    assert.equal(data.ok, true);
    assert.equal(calls, 3);
  });

  it('gives up after the retry budget and reports the status', async () => {
    handler = (_req, res) => json(res, 429, { error: 'slow down' }, { 'Retry-After': '0' });

    await assert.rejects(
      fetchJson(`${base}/always-rate-limited`, { provider: 'test', retries: 1 }),
      (err: unknown) => {
        assert.ok(err instanceof ProviderError);
        assert.equal(err.status, 429);
        assert.equal(err.retryable, true);
        return true;
      },
    );
    assert.equal(requests, 2);
  });

  it('does not retry a 4xx', async () => {
    handler = (_req, res) => json(res, 404, { error: 'not found' });

    await assert.rejects(
      fetchJson(`${base}/missing`, { provider: 'test', retries: 3 }),
      (err: unknown) => {
        assert.ok(err instanceof ProviderError);
        assert.equal(err.status, 404);
        assert.equal(err.retryable, false);
        return true;
      },
    );
    assert.equal(requests, 1);
  });

  it('times out and reports it', async () => {
    handler = (_req, res) => {
      setTimeout(() => json(res, 200, { ok: true }), 200);
    };

    await assert.rejects(
      fetchJson(`${base}/slow`, { provider: 'test', timeoutMs: 25, retries: 0 }),
      (err: unknown) => {
        assert.ok(err instanceof ProviderError);
        assert.match(err.message, /timed out/);
        return true;
      },
    );
  });

  it('reports a connection failure as a provider error', async () => {
    await assert.rejects(
      fetchJson('http://127.0.0.1:1/unreachable', { provider: 'test', retries: 0 }),
      (err: unknown) => {
        assert.ok(err instanceof ProviderError);
        assert.match(err.message, /could not be reached/);
        return true;
      },
    );
  });
});
