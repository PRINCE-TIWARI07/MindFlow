/**
 * Spotify Web API — optional.
 *
 * Enabled by setting `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in the
 * environment. The credentials never leave the backend.
 *
 * Spotify is the only provider that ships audio features, so it is also the
 * only one that can fill in a real BPM and musical key — which makes the mood
 * engine noticeably more accurate for these tracks.
 */

import { buildTrack } from '../song.js';
import type { Track } from '../types.js';
import { fetchJson, ProviderError } from './http.js';
import {
  offsetCursor,
  providerTrackId,
  resolveOffset,
  type CatalogueProvider,
  type ProviderPage,
  type ProviderSearchOptions,
} from './types.js';

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_BASE = 'https://api.spotify.com/v1';
const TIMEOUT_MS = 12000;

const KEY_NAMES = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

interface SpotifyToken {
  access_token: string;
  expires_in: number;
}

interface SpotifyImage {
  url: string;
  width?: number;
  height?: number;
}

interface SpotifyTrack {
  id: string;
  name: string;
  popularity?: number;
  explicit?: boolean;
  duration_ms?: number;
  preview_url?: string | null;
  external_urls?: { spotify?: string };
  artists?: { id: string; name: string }[];
  album?: {
    id: string;
    name: string;
    release_date?: string;
    images?: SpotifyImage[];
  };
}

interface SpotifyAudioFeatures {
  tempo?: number;
  key?: number;
  time_signature?: number;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function credentials(): { id: string; secret: string } | null {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) return null;
  return { id, secret };
}

export function spotifyEnabled(): boolean {
  return credentials() !== null;
}

async function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) return cachedToken.token;

  const creds = credentials();
  if (!creds) throw new ProviderError('Spotify credentials are not configured', 'Spotify', 401);

  const data = await fetchJson<SpotifyToken>(TOKEN_URL, {
    provider: 'Spotify',
    method: 'POST',
    timeoutMs: TIMEOUT_MS,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${creds.id}:${creds.secret}`).toString('base64')}`,
    },
    body: 'grant_type=client_credentials',
  });

  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return data.access_token;
}

async function apiGet<T>(path: string): Promise<T> {
  const token = await getToken();
  return fetchJson<T>(`${API_BASE}${path}`, {
    provider: 'Spotify',
    timeoutMs: TIMEOUT_MS,
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function normalizeSpotifyTrack(
  raw: SpotifyTrack,
  features?: SpotifyAudioFeatures | null,
): Track | null {
  if (!raw?.id || !raw.name) return null;

  const preview = raw.preview_url ?? null;
  const images = raw.album?.images ?? [];
  const artwork = images[0]?.url ?? null;
  const artists = raw.artists?.map((a) => a.name) ?? [];

  // Spotify publishes metadata and a 30 second preview.
  return buildTrack({
    id: providerTrackId('spotify', raw.id),
    provider: 'spotify',
    providerTrackId: raw.id,
    title: raw.name,
    artist: artists[0] ?? 'Unknown Artist',
    artists: artists.length ? artists : ['Unknown Artist'],
    artistHandle: (artists[0] ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    artistId: raw.artists?.[0]?.id ?? '',
    album: raw.album?.name ?? null,
    artwork,
    artworkMirrors: artwork ? [artwork] : [],
    durationSeconds: raw.duration_ms ? Math.round(raw.duration_ms / 1000) : 0,
    bpm: features?.tempo ? Math.round(features.tempo) : null,
    musicalKey:
      typeof features?.key === 'number' && features.key >= 0
        ? `${KEY_NAMES[features.key] ?? ''} major`
        : null,
    playCount: raw.popularity ?? 0,
    releaseDate: raw.album?.release_date ?? null,
    permalink: raw.external_urls?.spotify ?? null,
    explicit: Boolean(raw.explicit),
    previewUrl: preview,
    externalUrl: raw.external_urls?.spotify ?? null,
  });
}

/** Audio features are fetched for the first few tracks only — they cost a request each. */
async function fetchFeatures(tracks: SpotifyTrack[], limit = 10): Promise<Map<string, SpotifyAudioFeatures>> {
  const map = new Map<string, SpotifyAudioFeatures>();
  const targets = tracks.slice(0, limit);
  const settled = await Promise.allSettled(
    targets.map(async (track) => {
      const features = await apiGet<SpotifyAudioFeatures>(
        `/audio-features/${encodeURIComponent(track.id)}`,
      );
      return [track.id, features] as const;
    }),
  );
  for (const result of settled) {
    if (result.status === 'fulfilled') map.set(result.value[0], result.value[1]);
  }
  return map;
}

export async function searchSpotify(
  query: string,
  options: ProviderSearchOptions = {},
): Promise<ProviderPage> {
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 50);
  const offset = resolveOffset(options);
  const country = (options.country ?? 'US').toUpperCase();

  const params = new URLSearchParams({
    q: query,
    type: 'track',
    limit: String(limit),
    offset: String(offset),
    market: country,
  });

  const data = await apiGet<{
    tracks?: { items?: SpotifyTrack[]; next?: string | null; total?: number };
  }>(`/search?${params.toString()}`);
  const items = data.tracks?.items ?? [];
  const features = await fetchFeatures(items);

  const tracks = items
    .map((track) => normalizeSpotifyTrack(track, features.get(track.id)))
    .filter((track): track is Track => Boolean(track));

  const nextOffset = offset + tracks.length;
  const total = data.tracks?.total;
  const hasMore =
    tracks.length > 0 &&
    (Boolean(data.tracks?.next) || (typeof total === 'number' && nextOffset < total));

  return { tracks, ...(hasMore ? { nextCursor: offsetCursor(nextOffset) } : {}) };
}

export async function lookupSpotify(id: string): Promise<Track | null> {
  const raw = await apiGet<SpotifyTrack>(`/tracks/${encodeURIComponent(id)}`);
  let features: SpotifyAudioFeatures | null = null;
  try {
    features = await apiGet<SpotifyAudioFeatures>(
      `/audio-features/${encodeURIComponent(raw.id)}`,
    );
  } catch {
    features = null;
  }
  return normalizeSpotifyTrack(raw, features);
}

export const spotifyProvider: CatalogueProvider = {
  id: 'spotify',
  label: 'Spotify',
  audio: 'preview',
  enabled: spotifyEnabled,
  search: searchSpotify,
  get: lookupSpotify,
};
