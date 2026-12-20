/**
 * Opaque search cursors.
 *
 * Pagination is stateless: the cursor carries everything the next page needs,
 * so any server instance can answer it. It holds:
 *
 *   q         — the query it belongs to, so a stale cursor is ignored
 *   seen      — the ids already returned, so a page never repeats a track
 *   providers — the per-catalogue cursor for the next page
 *
 * The cursor is base64url JSON. It contains no credentials or personal data.
 */

export interface CursorPayload {
  v: 1;
  q: string;
  seen: string[];
  providers: Record<string, string>;
}

/** A page holds at most this many remembered ids — a bounded, honest cursor. */
const MAX_SEEN = 500;

export function encodeCursor(payload: CursorPayload): string {
  const seen = payload.seen.slice(-MAX_SEEN);
  const encoded = JSON.stringify({ ...payload, seen } satisfies CursorPayload);
  return Buffer.from(encoded, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined | null): CursorPayload | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<CursorPayload>;
    if (!parsed || parsed.v !== 1 || typeof parsed.q !== 'string') return null;

    const seen = Array.isArray(parsed.seen)
      ? parsed.seen.filter((id): id is string => typeof id === 'string')
      : [];

    const providers: Record<string, string> = {};
    if (parsed.providers && typeof parsed.providers === 'object') {
      for (const [id, value] of Object.entries(parsed.providers)) {
        if (typeof value === 'string' && value) providers[id] = value;
      }
    }

    return { v: 1, q: parsed.q, seen, providers };
  } catch {
    return null;
  }
}
