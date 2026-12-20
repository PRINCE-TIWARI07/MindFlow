import { buildTrack } from '../src/song.js';
import type { Track } from '../src/types.js';

let counter = 0;

/** Build a track for the tests. Everything is overridable. */
export function makeTrack(overrides: Partial<Track> & { id: string; title: string }): Track {
  counter += 1;
  const provider = overrides.provider ?? 'audius';
  return buildTrack({
    id: overrides.id,
    provider,
    providerTrackId: overrides.providerTrackId ?? overrides.id,
    title: overrides.title,
    artist: overrides.artist ?? 'Unknown Artist',
    artists: overrides.artists ?? [overrides.artist ?? 'Unknown Artist'],
    artistHandle: overrides.artistHandle ?? 'unknown',
    artistId: overrides.artistId ?? overrides.artist ?? `artist-${counter}`,
    album: overrides.album ?? null,
    artwork: overrides.artwork ?? null,
    artworkMirrors: overrides.artworkMirrors ?? [],
    durationSeconds: overrides.duration ?? 200,
    bpm: overrides.bpm ?? null,
    musicalKey: overrides.musicalKey ?? null,
    genre: overrides.genre ?? null,
    mood: overrides.mood ?? null,
    tags: overrides.tags ?? [],
    playCount: overrides.playCount ?? 1000,
    favoriteCount: overrides.favoriteCount ?? 10,
    releaseDate: overrides.releaseDate ?? '2024-01-01',
    permalink: overrides.permalink ?? null,
    license: overrides.license ?? null,
    explicit: overrides.explicit ?? false,
    fullStreamUrl:
      overrides.streamUrl !== undefined
        ? overrides.streamUrl
        : `https://stream.test/${overrides.id}.mp3`,
    previewUrl: overrides.previewUrl ?? null,
    externalUrl: overrides.externalUrl ?? null,
    isrc: overrides.isrc ?? null,
  });
}

/** A track that cannot be streamed (no audio source). */
export function makeUnplayableTrack(id: string, title: string): Track {
  return makeTrack({ id, title, streamUrl: '', isStreamable: false });
}
