/**
 * Catalogue providers.
 *
 * Every music catalogue the app can talk to is a `CatalogueProvider`. They all
 * return the same `Track` shape so the search pipeline, the mood pools and the
 * radio engine do not care where a track came from.
 *
 * Providers differ in what they can offer:
 *
 *   full     — the complete track can be streamed (Audius)
 *   preview  — only a 30 second preview can be streamed (iTunes, Deezer, Spotify)
 *   metadata — the track can be found but not played
 *
 * The distinction matters: metadata availability is never treated as permission
 * to stream the audio.
 */

import type { Track } from '../types.js';

export type ProviderAudio = 'full' | 'preview' | 'metadata';

export interface ProviderSearchOptions {
  limit?: number;
  /** Used when the caller has no cursor yet. */
  offset?: number;
  /**
   * An opaque cursor for the page after the last one. The cursor belongs to
   * the catalogue that issued it — the caller must not read or change it.
   */
  cursor?: string;
  /** Storefront / country code, when the provider supports it. */
  country?: string;
}

/** One page of a catalogue's answer. */
export interface ProviderPage {
  tracks: Track[];
  /** The cursor for the next page, when the catalogue has more results. */
  nextCursor?: string;
}

export interface CatalogueProvider {
  id: string;
  label: string;
  audio: ProviderAudio;
  /** False when the provider needs credentials that are not configured. */
  enabled(): boolean;
  /**
   * Search the catalogue. Pagination lives inside the adapter: the caller
   * only passes the cursor it got back and receives the next one.
   */
  search(query: string, options?: ProviderSearchOptions): Promise<ProviderPage>;
  /** Look a single track up. */
  get?(id: string): Promise<Track | null>;
}

export interface ProviderReport {
  id: string;
  label: string;
  audio: ProviderAudio;
  count: number;
  ok: boolean;
  error?: string;
  durationMs: number;
}

/** Build a provider-scoped id so two catalogues can never collide. */
export function scopedId(provider: string, id: string | number): string {
  return `${provider}:${id}`;
}

/** Split a provider-scoped id back into its parts. */
export function parseScopedId(id: string): { provider: string; rawId: string } {
  const match = /^([a-z]+):(.+)$/i.exec(id);
  if (!match) return { provider: 'audius', rawId: id };
  return { provider: match[1].toLowerCase(), rawId: match[2] };
}

/** Audius ids are kept as they are, everything else is namespaced. */
export function providerTrackId(provider: string, rawId: string | number): string {
  return provider === 'audius' ? String(rawId) : scopedId(provider, rawId);
}

/**
 * Offset cursors.
 *
 * Most catalogues page with an offset, so the cursor is simply the offset.
 * It stays a string so a catalogue that uses real cursors can return
 * something else without changing the interface.
 */
export function offsetCursor(offset: number): string {
  return String(Math.max(0, Math.floor(offset)));
}

export function offsetFromCursor(cursor: string | undefined | null): number {
  const value = Number(cursor ?? 0);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

/** The offset a request should start at: the cursor wins over the offset. */
export function resolveOffset(options: ProviderSearchOptions = {}): number {
  if (options.cursor !== undefined && options.cursor !== null) {
    return offsetFromCursor(options.cursor);
  }
  return Math.max(options.offset ?? 0, 0);
}
