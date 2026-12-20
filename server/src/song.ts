/**
 * The common song model.
 *
 * Every provider maps its own response into this shape, so nothing
 * downstream has to know where a track came from.
 *
 * The important rule: `fullPlaybackAvailable` is a verified provider
 * capability. A metadata record on its own never means the complete
 * recording can be streamed.
 */

import type { AudioQuality, Track } from './types.js';

export interface TrackInput {
  id: string;
  provider: string;
  providerTrackId: string;
  title: string;
  artist: string;
  artists?: string[];
  artistHandle?: string;
  artistId?: string;
  album?: string | null;
  artwork?: string | null;
  artworkMirrors?: string[];
  durationSeconds?: number;
  bpm?: number | null;
  musicalKey?: string | null;
  genre?: string | null;
  mood?: string | null;
  tags?: string[];
  playCount?: number;
  favoriteCount?: number;
  releaseDate?: string | null;
  permalink?: string | null;
  license?: string | null;
  explicit?: boolean;
  /** The complete recording, when the provider serves one. */
  fullStreamUrl?: string | null;
  /** The short preview, when the provider only offers one. */
  previewUrl?: string | null;
  externalUrl?: string | null;
  isrc?: string | null;
}

/** Does this provider serve the complete recording? */
export function providerServesFullTracks(provider: string): boolean {
  return provider === 'audius';
}

export function buildTrack(input: TrackInput): Track {
  const duration = Math.max(0, Math.round(input.durationSeconds ?? 0));
  const artists = input.artists?.length ? input.artists : [input.artist];
  const full = input.fullStreamUrl ?? null;
  const preview = input.previewUrl ?? null;

  // The complete recording wins when the provider has one.
  const fullPlaybackAvailable = providerServesFullTracks(input.provider) && Boolean(full);
  const streamUrl = full ?? preview ?? '';

  return {
    id: input.id,
    provider: input.provider,
    providerTrackId: input.providerTrackId,
    title: input.title,
    artist: input.artist,
    artists,
    artistHandle: input.artistHandle ?? '',
    artistId: input.artistId ?? '',
    album: input.album ?? null,
    artwork: input.artwork ?? null,
    artworkMirrors: input.artworkMirrors ?? [],
    duration,
    durationMs: duration * 1000,
    bpm: input.bpm ?? null,
    musicalKey: input.musicalKey ?? null,
    genre: input.genre ?? null,
    mood: input.mood ?? null,
    tags: input.tags ?? [],
    playCount: input.playCount ?? 0,
    favoriteCount: input.favoriteCount ?? 0,
    releaseDate: input.releaseDate ?? null,
    permalink: input.permalink ?? null,
    license: input.license ?? null,
    explicit: input.explicit ?? false,
    isStreamable: Boolean(streamUrl),
    streamUrl,
    previewUrl: preview,
    fullPlaybackAvailable,
    isPreview: !fullPlaybackAvailable && Boolean(preview),
    externalUrl: input.externalUrl ?? null,
    isrc: input.isrc ?? null,
  };
}

/** A track that cannot be played at all. */
export function emptyQuality(): AudioQuality {
  return {
    source: 'none',
    label: 'unknown',
    bitrateKbps: null,
    contentType: null,
    lossless: false,
    verified: false,
  };
}

/**
 * Rebuild a complete track from a (validated) partial payload — the browser
 * sends the track it is playing back to the server.
 */
export function toTrack(input: {
  id: string;
  provider?: string;
  providerTrackId?: string;
  title: string;
  artist?: string;
  artists?: string[];
  artistHandle?: string;
  artistId?: string;
  album?: string | null;
  artwork?: string | null;
  artworkMirrors?: string[];
  duration?: number;
  bpm?: number | null;
  musicalKey?: string | null;
  genre?: string | null;
  mood?: string | null;
  tags?: string[];
  playCount?: number;
  favoriteCount?: number;
  releaseDate?: string | null;
  permalink?: string | null;
  license?: string | null;
  explicit?: boolean;
  streamUrl?: string;
  previewUrl?: string | null;
  externalUrl?: string | null;
  isrc?: string | null;
}): Track {
  const provider = input.provider ?? 'audius';
  const streamUrl = input.streamUrl ?? '';
  const previewUrl = input.previewUrl ?? null;

  return buildTrack({
    id: input.id,
    provider,
    providerTrackId: input.providerTrackId ?? input.id,
    title: input.title,
    artist: input.artist ?? '',
    artists: input.artists,
    artistHandle: input.artistHandle,
    artistId: input.artistId,
    album: input.album ?? null,
    artwork: input.artwork ?? null,
    artworkMirrors: input.artworkMirrors,
    durationSeconds: input.duration ?? 0,
    bpm: input.bpm ?? null,
    musicalKey: input.musicalKey ?? null,
    genre: input.genre ?? null,
    mood: input.mood ?? null,
    tags: input.tags,
    playCount: input.playCount,
    favoriteCount: input.favoriteCount,
    releaseDate: input.releaseDate ?? null,
    permalink: input.permalink ?? null,
    license: input.license ?? null,
    explicit: input.explicit,
    // The browser sends the URL it is actually streaming.
    fullStreamUrl: providerServesFullTracks(provider) ? streamUrl || null : null,
    previewUrl: previewUrl ?? (providerServesFullTracks(provider) ? null : streamUrl || null),
    externalUrl: input.externalUrl ?? null,
    isrc: input.isrc ?? null,
  });
}
