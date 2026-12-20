/**
 * Verified information about the audio a provider actually serves.
 *
 * Nothing here is assumed: `verified` is only true when the numbers were
 * measured against the real stream, and `lossless` is only true when the
 * source confirms a lossless format.
 */
export interface AudioQuality {
  /** The provider the measurement came from. */
  source: string;
  /** Human readable, e.g. "320 kbps MP3". */
  label: string;
  /** Measured average bitrate in kbps, when it could be determined. */
  bitrateKbps: number | null;
  /** The measured content type, e.g. "audio/mpeg". */
  contentType: string | null;
  /** True only when the source confirms a lossless format. */
  lossless: boolean;
  /** True when the numbers were measured rather than assumed. */
  verified: boolean;
}

export interface Track {
  id: string;
  /** Which catalogue the track came from (audius, itunes, deezer, spotify). */
  provider: string;
  /** The id of the track at that provider. */
  providerTrackId: string;
  title: string;
  /** The primary artist. */
  artist: string;
  /** Every credited artist. */
  artists: string[];
  artistHandle: string;
  artistId: string;
  album: string | null;
  artwork: string | null;
  artworkMirrors: string[];
  /** The length in seconds. */
  duration: number;
  /** The length in milliseconds. */
  durationMs: number;
  bpm: number | null;
  musicalKey: string | null;
  genre: string | null;
  mood: string | null;
  tags: string[];
  playCount: number;
  favoriteCount: number;
  releaseDate: string | null;
  permalink: string | null;
  license: string | null;
  explicit: boolean;
  isStreamable: boolean;
  /** The URL the player streams from. */
  streamUrl: string;
  /** The short preview, when the provider only offers one. */
  previewUrl: string | null;
  /**
   * True when the provider is verified to serve the complete recording.
   * This is a provider capability, never an assumption.
   */
  fullPlaybackAvailable: boolean;
  /** True when only a short preview can be streamed. */
  isPreview: boolean;
  /** The page of the track on the original catalogue. */
  externalUrl: string | null;
  /** The ISRC of the recording, when the catalogue publishes one. */
  isrc: string | null;
}

export interface MoodDef {
  id: string;
  label: string;
  emoji: string;
  description: string;
  color: string;
  color2: string;
  keywords: string[];
  genres: string[];
  queries: string[];
  bpmRange?: { min: number; max: number };
}

export interface MoodScore {
  moodId: string;
  label: string;
  score: number;
  share: number;
  hits: string[];
}

export interface MoodAnalysis {
  moodId: string;
  label: string;
  emoji: string;
  color: string;
  color2: string;
  confidence: number;
  scores: MoodScore[];
  evidence: string[];
}

export interface Playlist {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  tracks: Track[];
  source?: 'manual' | 'generated';
  prompt?: string;
  insight?: { matched: string[]; reasoning: string[] };
  feedback?: { rating: 'up' | 'down'; at: string } | null;
}

export type RepeatMode = 'off' | 'all' | 'one';

/** Where a queue entry came from. Manual entries always win over automatic ones. */
export type QueueSource = 'playlist' | 'manual' | 'radio' | 'mood';

/** Whether the user or the engine put the entry in the queue. */
export type AddedBy = 'user' | 'system';

export interface QueueItem {
  songId: string;
  source: QueueSource;
  addedBy: AddedBy;
  track: Track;
}

/**
 * The explicit playback context. It decides which catalogue automatic
 * recommendations are allowed to come from.
 */
export type PlaybackContext =
  | {
      type: 'playlist';
      playlistId: string;
      shuffle: boolean;
      repeat: RepeatMode;
    }
  | {
      type: 'radio';
      seedSongId: string;
      shuffle: boolean;
      repeat: RepeatMode;
    }
  | {
      type: 'mood';
      mood: string;
      playlistId?: string;
      source: 'playlist' | 'generated';
      shuffle: boolean;
      repeat: RepeatMode;
    };

export type PlaybackContextType = PlaybackContext['type'];
