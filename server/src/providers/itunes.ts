/**
 * iTunes Search API.
 *
 * No API key, no account, and one of the largest catalogues in the world. It
 * also supports storefronts, so a Bollywood search can be answered from the
 * Indian catalogue and a Korean search from the Korean one.
 *
 * iTunes only exposes a 30 second preview for most tracks, so every track it
 * returns is marked as a preview.
 */

import { buildTrack } from '../song.js';
import type { Track } from '../types.js';
import { fetchJson } from './http.js';
import {
  offsetCursor,
  providerTrackId,
  resolveOffset,
  type CatalogueProvider,
  type ProviderPage,
  type ProviderSearchOptions,
} from './types.js';

const BASE = 'https://itunes.apple.com';
const DEFAULT_COUNTRY = 'US';
const TIMEOUT_MS = 12000;

interface ItunesTrack {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  artistId?: number;
  artistName?: string;
  collectionId?: number;
  collectionName?: string;
  trackName?: string;
  trackCensoredName?: string;
  trackViewUrl?: string;
  artistViewUrl?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
  releaseDate?: string;
  collectionExplicitness?: string;
  trackExplicitness?: string;
  isStreamable?: boolean;
}

function artwork(size: number, url?: string): string | null {
  if (!url) return null;
  return url.replace(/\/\d+x\d+bb\.jpg$/, `/${size}x${size}bb.jpg`);
}

function slug(url?: string): string {
  if (!url) return '';
  const match = /\/artist\/([^/?]+)/.exec(url);
  return match ? match[1] : '';
}

export function normalizeItunesTrack(raw: ItunesTrack): Track | null {
  if (!raw?.trackId || !raw.trackName) return null;

  const preview = raw.previewUrl ?? null;
  const genre = raw.primaryGenreName ?? null;
  const title = raw.trackCensoredName || raw.trackName;
  const artist = raw.artistName ?? 'Unknown Artist';
  const artists = artist
    .split(/\s*(?:,|&|\+|\/|feat\.?|ft\.?|\bx\b)\s*/i)
    .map((name) => name.trim())
    .filter(Boolean);

  // iTunes publishes metadata and a 30 second preview — never the complete
  // recording.
  return buildTrack({
    id: providerTrackId('itunes', raw.trackId),
    provider: 'itunes',
    providerTrackId: String(raw.trackId),
    title,
    artist,
    artists: artists.length ? artists : [artist],
    artistHandle: slug(raw.artistViewUrl),
    artistId: raw.artistId ? String(raw.artistId) : '',
    album: raw.collectionName ?? null,
    artwork: artwork(600, raw.artworkUrl100),
    artworkMirrors: raw.artworkUrl100 ? [artwork(600, raw.artworkUrl100) as string] : [],
    durationSeconds: raw.trackTimeMillis ? Math.round(raw.trackTimeMillis / 1000) : 0,
    genre,
    tags: [genre, raw.kind].filter((value): value is string => Boolean(value)),
    releaseDate: raw.releaseDate ?? null,
    permalink: raw.trackViewUrl ?? null,
    explicit: raw.trackExplicitness === 'explicit',
    previewUrl: preview,
    externalUrl: raw.trackViewUrl ?? null,
  });
}

async function getJson<T>(url: string): Promise<T> {
  return fetchJson<T>(url, { provider: 'iTunes', timeoutMs: TIMEOUT_MS });
}

export async function searchItunes(
  query: string,
  options: ProviderSearchOptions = {},
): Promise<ProviderPage> {
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 200);
  const offset = resolveOffset(options);
  const country = (options.country ?? DEFAULT_COUNTRY).toUpperCase();

  // The iTunes search endpoint silently ignores `offset`, so the page is cut
  // out of a larger response instead. `limit` is capped at 200 by the API.
  const requested = Math.min(offset + limit, 200);

  const params = new URLSearchParams({
    term: query,
    media: 'music',
    entity: 'song',
    limit: String(requested),
    country,
  });

  const data = await getJson<{ results?: ItunesTrack[] }>(
    `${BASE}/search?${params.toString()}`,
  );
  const all = (data.results ?? [])
    .map(normalizeItunesTrack)
    .filter((track): track is Track => Boolean(track));

  const tracks = all.slice(offset, offset + limit);
  const nextOffset = offset + tracks.length;
  // `resultCount` describes this response, not the size of the catalogue, so
  // a short page (or hitting the 200 result ceiling) is the only stop signal.
  const exhausted = all.length < requested || nextOffset >= 200;
  const hasMore = tracks.length > 0 && !exhausted;

  return { tracks, ...(hasMore ? { nextCursor: offsetCursor(nextOffset) } : {}) };
}

export async function lookupItunes(id: string): Promise<Track | null> {
  const params = new URLSearchParams({ id, entity: 'song' });
  const data = await getJson<{ results?: ItunesTrack[] }>(`${BASE}/lookup?${params.toString()}`);
  const track = (data.results ?? [])[0];
  return track ? normalizeItunesTrack(track) : null;
}

export const itunesProvider: CatalogueProvider = {
  id: 'itunes',
  label: 'iTunes',
  audio: 'preview',
  enabled: () => true,
  search: searchItunes,
  get: lookupItunes,
};
