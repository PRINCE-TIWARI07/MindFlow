import { buildTrack } from './song.js';
import { fetchJson } from './providers/http.js';
import type { Track } from './types.js';

const APP_NAME = 'moodflow';
const API_BASE = 'https://api.audius.co/v1';
const DISCOVERY_BASE = 'https://discoveryprovider.audius.co/v1';

/**
 * The primary catalogue provider. The discovery node is used as a fallback so
 * a flaky aggregator does not mean an empty search result.
 */
export const CATALOG_PROVIDERS = [
  { id: 'primary', base: API_BASE },
  { id: 'discovery', base: DISCOVERY_BASE },
] as const;

async function getJson<T>(url: string): Promise<T> {
  return fetchJson<T>(url, { provider: 'Audius', timeoutMs: 15000 });
}

function streamUrl(id: string): string {
  // `api.audius.co` routes to a healthy content node; the discovery node's
  // own stream endpoint 404s for tracks it has not indexed yet.
  return `${API_BASE}/tracks/${id}/stream?app_name=${APP_NAME}`;
}

export function normalizeTrack(raw: any): Track {
  const user = raw?.user ?? {};
  const coverCid: string | null = raw?.cover_art_sizes ?? null;
  const mirrorHosts: string[] = Array.isArray(raw?.artwork?.mirrors) ? raw.artwork.mirrors : [];
  const artworkMirrors = coverCid
    ? mirrorHosts.map((host) => `${host}/content/${coverCid}/480x480.jpg`)
    : [];
  const artwork: string | null =
    raw?.artwork?.['480x480'] ?? raw?.artwork?.['150x150'] ?? artworkMirrors[0] ?? null;
  const tags = Array.isArray(raw?.tags)
    ? raw.tags
    : typeof raw?.tags === 'string' && raw.tags.length
      ? raw.tags.split(',').map((t: string) => t.trim()).filter(Boolean)
      : [];

  const id = String(raw?.id ?? '');
  const artist = user.name ?? user.handle ?? 'Unknown Artist';

  // Audius serves the complete recording the artist uploaded.
  return buildTrack({
    id,
    provider: 'audius',
    providerTrackId: id,
    title: raw?.title ?? 'Untitled',
    artist,
    artists: [artist],
    artistHandle: user.handle ?? '',
    artistId: user.user_id ? String(user.user_id) : '',
    album: raw?.album_name ?? raw?.album?.title ?? null,
    artwork,
    artworkMirrors,
    durationSeconds: Number(raw?.duration ?? 0),
    bpm: raw?.bpm ? Math.round(Number(raw.bpm)) : null,
    musicalKey: raw?.musical_key ?? null,
    genre: raw?.genre ?? null,
    mood: raw?.mood ?? null,
    tags,
    playCount: Number(raw?.play_count ?? 0),
    favoriteCount: Number(raw?.favorite_count ?? 0),
    releaseDate: raw?.release_date ?? raw?.created_at ?? null,
    permalink: raw?.permalink ?? null,
    license: raw?.license ?? null,
    explicit: Boolean(raw?.is_explicit ?? raw?.explicit),
    fullStreamUrl: id ? streamUrl(id) : null,
    externalUrl: raw?.permalink ?? null,
  });
}

interface SearchParams {
  query?: string;
  genre?: string;
  tags?: string;
  limit?: number;
  offset?: number;
}

export function isReasonableLength(track: Track): boolean {
  // Audius hosts a lot of multi-hour DJ mixes — keep the queue human sized.
  return track.duration >= 20 && track.duration <= 1800;
}

async function searchWithProvider(
  provider: { id: string; base: string },
  params: SearchParams,
): Promise<Track[]> {
  const q = new URLSearchParams({ app_name: APP_NAME });
  if (params.query) q.set('query', params.query);
  if (params.genre) q.set('genre', params.genre);
  if (params.tags) q.set('tags', params.tags);
  q.set('limit', String(Math.min(Math.max(params.limit ?? 25, 1), 50)));
  if (params.offset) q.set('offset', String(params.offset));

  const data = await getJson<{ data?: any[] }>(`${provider.base}/tracks/search?${q.toString()}`);
  return (data.data ?? []).map(normalizeTrack).filter((t) => t.id && t.isStreamable);
}

export async function searchTracks(params: SearchParams): Promise<Track[]> {
  return searchWithProvider(CATALOG_PROVIDERS[0], params);
}

/** The authorised fallback provider — used when the primary returns too little. */
export async function searchTracksFallback(params: SearchParams): Promise<Track[]> {
  return searchWithProvider(CATALOG_PROVIDERS[1], params);
}

export async function trendingTracks(limit = 50): Promise<Track[]> {
  const data = await getJson<{ data?: any[] }>(
    `${API_BASE}/tracks/trending?app_name=${APP_NAME}&limit=${limit}`,
  );
  return (data.data ?? []).map(normalizeTrack).filter((t) => t.id && t.isStreamable);
}

export async function getTrack(id: string): Promise<Track | null> {
  const data = await getJson<{ data?: any }>(
    `${API_BASE}/tracks/${encodeURIComponent(id)}?app_name=${APP_NAME}`,
  );
  if (!data?.data?.id) return null;
  return normalizeTrack(data.data);
}

export async function artistTracks(userId: string, limit = 25): Promise<Track[]> {
  const data = await getJson<{ data?: any[] }>(
    `${API_BASE}/users/${encodeURIComponent(userId)}/tracks?app_name=${APP_NAME}&limit=${limit}`,
  );
  return (data.data ?? []).map(normalizeTrack).filter((t) => t.id && t.isStreamable);
}
