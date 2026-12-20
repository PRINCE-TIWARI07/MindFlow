/**
 * The shared HTTP layer for the catalogue providers.
 *
 * Every provider talks to a third party that can be slow, rate limited or
 * briefly unavailable. This module centralises the three things every
 * adapter needs:
 *
 *   - a timeout, so one slow catalogue can never stall the whole search
 *   - rate-limit handling, so a 429 is waited out instead of failing
 *   - bounded retries with exponential backoff for transient failures
 *
 * A failure is always reported as a `ProviderError` that carries the status
 * the upstream sent, so the fan-out can say exactly which catalogue failed
 * and why.
 */

const USER_AGENT = 'moodflow/1.0';
const BASE_BACKOFF_MS = 350;
const MAX_BACKOFF_MS = 8000;
const MAX_RETRY_AFTER_MS = 15000;

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status: number | null = null,
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = 'ProviderError';
  }

  /** True when trying again later could work. */
  get retryable(): boolean {
    if (this.status === null) return true;
    return this.status === 429 || this.status >= 500;
  }
}

export interface ProviderRequestOptions {
  /** The catalogue this request belongs to — used in the error message. */
  provider: string;
  timeoutMs?: number;
  /** How many extra attempts a transient failure gets. */
  retries?: number;
  headers?: Record<string, string>;
  method?: 'GET' | 'POST';
  body?: string;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * `Retry-After` is either a number of seconds or an HTTP date.
 */
export function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return null;
}

/** Exponential backoff with a little jitter, so parallel retries do not sync up. */
export function backoffMs(attempt: number, retryAfterMs: number | null): number {
  if (retryAfterMs !== null) return Math.min(retryAfterMs, MAX_RETRY_AFTER_MS);
  const base = BASE_BACKOFF_MS * 2 ** attempt;
  const jitter = base * 0.25 * Math.random();
  return Math.min(Math.round(base + jitter), MAX_BACKOFF_MS);
}

function isTimeout(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  return name === 'TimeoutError' || name === 'AbortError';
}

/**
 * Fetch JSON from a catalogue with a timeout, rate-limit handling and
 * bounded retries. Throws a `ProviderError` when the catalogue cannot be
 * used.
 */
export async function fetchJson<T>(
  url: string,
  options: ProviderRequestOptions,
): Promise<T> {
  const { provider, timeoutMs = 12000, retries = 2, headers } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        method: options.method ?? 'GET',
        body: options.body,
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) return (await res.json()) as T;

      const status = res.status;
      const retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));

      if (status === 429 || status >= 500) {
        lastError = new ProviderError(
          `${provider} responded ${status}`,
          provider,
          status,
          retryAfterMs,
        );
        if (attempt < retries) {
          await sleep(backoffMs(attempt, retryAfterMs));
          continue;
        }
        throw lastError;
      }

      // A 4xx is the caller's fault — retrying it would only waste requests.
      throw new ProviderError(`${provider} responded ${status}`, provider, status);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      lastError = err;
      if (attempt < retries) {
        await sleep(backoffMs(attempt, null));
        continue;
      }
    }
  }

  const reason = isTimeout(lastError)
    ? `timed out after ${timeoutMs}ms`
    : ((lastError as Error)?.message ?? 'unknown error');
  throw new ProviderError(`${provider} could not be reached: ${reason}`, provider);
}
