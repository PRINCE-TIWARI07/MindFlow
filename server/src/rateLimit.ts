/**
 * A small fixed-window rate limiter for the API.
 *
 * MoodFlow is a single-user app, so the default is deliberately generous. The
 * limiter is here to stop a runaway client loop (or a hostile page that has
 * found the local server) from hammering the catalogue endpoints and burning
 * provider quota — not to police normal listening.
 */

import type { NextFunction, Request, Response } from 'express';

export interface RateLimitOptions {
  /** Length of the window. */
  windowMs?: number;
  /** Requests allowed per key per window. */
  max?: number;
  /** Clock injection, so the tests do not have to sleep. */
  now?: () => number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Epoch milliseconds at which the current window ends. */
  resetAt: number;
  retryAfterMs: number;
}

export interface RateLimiter {
  consume(key: string): RateLimitResult;
  reset(): void;
  readonly size: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX = 600;

export function createRateLimiter(options: RateLimitOptions = {}): RateLimiter {
  // A malformed env value must not disable the limiter (NaN would block or
  // unblock everything), so fall back to the defaults.
  const windowMs =
    options.windowMs !== undefined && Number.isFinite(options.windowMs)
      ? Math.max(Math.floor(options.windowMs), 1)
      : DEFAULT_WINDOW_MS;
  const max =
    options.max !== undefined && Number.isFinite(options.max)
      ? Math.max(Math.floor(options.max), 1)
      : DEFAULT_MAX;
  const now = options.now ?? Date.now;
  const buckets = new Map<string, { count: number; resetAt: number }>();
  let calls = 0;

  // Drop expired windows once the map is large, so a long-running server does
  // not accumulate one entry per address forever.
  const prune = (time: number) => {
    if (buckets.size < 10_000) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= time) buckets.delete(key);
    }
  };

  return {
    consume(key: string): RateLimitResult {
      const time = now();
      calls += 1;
      if (calls % 1000 === 0) prune(time);

      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= time) {
        const resetAt = time + windowMs;
        buckets.set(key, { count: 1, resetAt });
        return { allowed: true, limit: max, remaining: max - 1, resetAt, retryAfterMs: 0 };
      }

      bucket.count += 1;
      const allowed = bucket.count <= max;
      return {
        allowed,
        limit: max,
        remaining: Math.max(max - bucket.count, 0),
        resetAt: bucket.resetAt,
        retryAfterMs: allowed ? 0 : bucket.resetAt - time,
      };
    },

    reset(): void {
      buckets.clear();
      calls = 0;
    },

    get size(): number {
      return buckets.size;
    },
  };
}

/**
 * Express middleware. Every response advertises the budget, and a rejected
 * request is answered with `429` and `Retry-After` so a client can back off.
 */
export function rateLimit(options: RateLimitOptions = {}) {
  const limiter = createRateLimiter(options);

  return function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const result = limiter.consume(key);

    res.setHeader('RateLimit-Limit', String(result.limit));
    res.setHeader('RateLimit-Remaining', String(result.remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      res.status(429).json({ error: 'Too many requests. Try again shortly.' });
      return;
    }

    next();
  };
}
