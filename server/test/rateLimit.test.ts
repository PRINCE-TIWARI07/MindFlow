/**
 * The API rate limiter.
 *
 * The unit tests drive the clock, so they never sleep. One integration test
 * runs the real middleware over HTTP to prove the `429` and its headers.
 */

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { createRateLimiter, rateLimit } from '../src/rateLimit.js';

describe('rate limiter', () => {
  it('allows the budget and then refuses', () => {
    let time = 1_000;
    const limiter = createRateLimiter({ max: 3, windowMs: 60_000, now: () => time });

    for (let i = 0; i < 3; i += 1) {
      const result = limiter.consume('1.2.3.4');
      assert.equal(result.allowed, true);
      assert.equal(result.remaining, 3 - (i + 1));
    }

    const blocked = limiter.consume('1.2.3.4');
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.equal(blocked.retryAfterMs, 60_000);
  });

  it('opens a fresh window when the old one expires', () => {
    let time = 0;
    const limiter = createRateLimiter({ max: 1, windowMs: 1_000, now: () => time });

    assert.equal(limiter.consume('key').allowed, true);
    assert.equal(limiter.consume('key').allowed, false);

    time = 1_001;
    const next = limiter.consume('key');
    assert.equal(next.allowed, true);
    assert.equal(next.remaining, 0);
  });

  it('counts each caller separately', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 1_000 });
    assert.equal(limiter.consume('a').allowed, true);
    assert.equal(limiter.consume('b').allowed, true);
    assert.equal(limiter.consume('a').allowed, false);
  });

  it('counts requests, not identities, when the map is pruned', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1_000 });
    assert.equal(limiter.size, 0);
    limiter.consume('a');
    assert.equal(limiter.size, 1);
    limiter.reset();
    assert.equal(limiter.size, 0);
    assert.equal(limiter.consume('a').allowed, true);
  });

  it('falls back to defaults when configured with junk', () => {
    const limiter = createRateLimiter({ max: Number.NaN, windowMs: Number.NaN });
    const result = limiter.consume('a');
    assert.equal(result.allowed, true);
    assert.equal(result.limit, 600);
  });
});

describe('rate limit middleware', () => {
  const app = express();
  app.use(rateLimit({ max: 2, windowMs: 60_000 }));
  app.get('/ping', (_req, res) => res.json({ ok: true }));

  let server: ReturnType<typeof app.listen>;

  before(
    () =>
      new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => resolve());
      }),
  );
  after(
    () =>
      new Promise<void>((resolve) => {
        // fetch keeps the socket alive, so the open connections must be closed
        // before the server will finish shutting down.
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  );

  it('answers 429 with Retry-After once the budget is spent', async () => {
    const { port } = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}/ping`;

    const first = await fetch(url);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('ratelimit-limit'), '2');
    assert.equal(first.headers.get('ratelimit-remaining'), '1');

    const second = await fetch(url);
    assert.equal(second.status, 200);
    assert.equal(second.headers.get('ratelimit-remaining'), '0');

    const third = await fetch(url);
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers.get('retry-after')) >= 1);
    assert.match(((await third.json()) as { error: string }).error, /too many/i);
  });
});
