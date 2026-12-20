/**
 * Deezer API.
 *
 * No API key. Deezer exposes the ISRC of every recording, which makes it the
 * best source for identifying "the same song" across catalogues.
 *
 * Like iTunes it only offers 30 second previews for playback.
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

const BASE = 'https://api.deezer.com';
const TIMEOUT_MS = 12000;

interface DeezerArtist {
  id?: number;
  name?: string;
  picture?: string;
  picture_medium?: string;
  picture_big?: string;
}

interface DeezerAlbum {
  id?: number;
  title?: string;
  cover?: string;
  cover_medium?: string;
  cover_big?: string;
}

interface DeezerTrack {
  id?: number;
  title?: string;
  title_short?: string;
  duration?: number;
  preview?: string;
  link?: string;
  isrc?: string;
  explicit_lyrics?: boolean;
  artist?: DeezerArtist;
  album?: DeezerAlbum;
  contributors?: { id?: number; name?: string }[];
}

async function getJson<T>(url: string): Promise<T> {
  return fetchJson<T>(url, { provider: 'Deezer', timeoutMs: TIMEOUT_MS });
}

export function normalizeDeezerTrack(raw: DeezerTrack): Track | null {
  if (!raw?.id || !raw.title) return null;

  const artist = raw.artist ?? raw.contributors?.[0];
  const album = raw.album;
  const preview = raw.preview ?? null;
  const artwork = album?.cover_big ?? album?.cover_medium ?? album?.cover ?? null;
  const artistName = artist?.name ?? 'Unknown Artist';
  const contributors = raw.contributors?.map((c) => c.name).filter(Boolean) as string[] | undefined;

  // Deezer publishes metadata and a 30 second preview.
  return buildTrack({
    id: providerTrackId('deezer', raw.id),
    provider: 'deezer',
    providerTrackId: String(raw.id),
    title: raw.title_short || raw.title,
    artist: artistName,
    artists: contributors?.length ? contributors : [artistName],
    artistHandle: artistName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    artistId: artist?.id ? String(artist.id) : '',
    album: album?.title ?? null,
    artwork,
    artworkMirrors: artwork ? [artwork] : [],
    durationSeconds: raw.duration ?? 0,
    explicit: Boolean(raw.explicit_lyrics),
    previewUrl: preview,
    externalUrl: raw.link ?? null,
    isrc: raw.isrc ?? null,
  });
}

export async function searchDeezer(
  query: string,
  options: ProviderSearchOptions = {},
): Promise<ProviderPage> {
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);
  const offset = resolveOffset(options);

  const params = new URLSearchParams({ q: query, limit: String(limit) });
  if (offset) params.set('index', String(offset));

  const data = await getJson<{ data?: DeezerTrack[]; total?: number; next?: string }>(
    `${BASE}/search?${params.toString()}`,
  );
  const tracks = (data.data ?? [])
    .map(normalizeDeezerTrack)
    .filter((track): track is Track => Boolean(track));

  const nextOffset = offset + tracks.length;
  const hasMore =
    tracks.length > 0 &&
    (Boolean(data.next) || (typeof data.total === 'number' && nextOffset < data.total));

  return { tracks, ...(hasMore ? { nextCursor: offsetCursor(nextOffset) } : {}) };
}

export async function lookupDeezer(id: string): Promise<Track | null> {
  const data = await getJson<DeezerTrack>(`${BASE}/track/${encodeURIComponent(id)}`);
  return normalizeDeezerTrack(data);
}

export const deezerProvider: CatalogueProvider = {
  id: 'deezer',
  label: 'Deezer',
  audio: 'preview',
  enabled: () => true,
  search: searchDeezer,
  get: lookupDeezer,
};
