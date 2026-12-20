export interface Track {
  id: string;
  title: string;
  artist: string;
  /** Every credited artist. */
  artists?: string[];
  artistHandle: string;
  artistId: string;
  album: string | null;
  artwork: string | null;
  artworkMirrors: string[];
  duration: number;
  /** The length in milliseconds. */
  durationMs?: number;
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
  explicit?: boolean;
  isStreamable: boolean;
  streamUrl: string;
  /** The short preview, when the provider only offers one. */
  previewUrl?: string | null;
  /** True when the provider is verified to serve the complete recording. */
  fullPlaybackAvailable?: boolean;
  /** True when only a short preview can be streamed. */
  isPreview?: boolean;
  /** Which catalogue the track came from (audius, itunes, deezer, spotify). */
  provider?: string;
  /** The id of the track at that provider. */
  providerTrackId?: string;
  /** The page of the track on the original catalogue. */
  externalUrl?: string | null;
  /** The ISRC of the recording, when the catalogue publishes one. */
  isrc?: string | null;
}

/** Verified information about the audio a provider actually serves. */
export interface AudioQuality {
  source: string;
  label: string;
  bitrateKbps: number | null;
  contentType: string | null;
  lossless: boolean;
  verified: boolean;
}

/** Whether a track can really be played, and at what quality. */
export interface PlaybackAvailability {
  id: string;
  provider: string;
  fullPlaybackAvailable: boolean;
  previewAvailable: boolean;
  playbackUrl: string | null;
  quality: AudioQuality | null;
  durationMs: number | null;
  reason: string | null;
  verifiedAt: string;
}

export interface Mood {
  id: string;
  label: string;
  emoji: string;
  description: string;
  color: string;
  color2: string;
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
 * The active playback context. It decides which catalogue the automatic
 * recommendations are allowed to come from.
 */
export type PlaybackContext =
  | { type: 'playlist'; playlistId: string; shuffle: boolean; repeat: RepeatMode }
  | { type: 'radio'; seedSongId: string; shuffle: boolean; repeat: RepeatMode }
  | {
      type: 'mood';
      mood: string;
      playlistId?: string;
      source: 'playlist' | 'generated';
      shuffle: boolean;
      repeat: RepeatMode;
    };

export interface PlaybackState {
  queue: QueueItem[];
  context: PlaybackContext | null;
  contextLabel?: string;
  repeat: RepeatMode;
  shuffle: boolean;
  currentId: string | null;
  position: number;
  volume: number;
  updatedAt: string;
}

export interface SearchPagination {
  limit: number;
  hasMore: boolean;
  /** Opaque cursor for the next page; null when there is none. */
  nextCursor: string | null;
}

export interface SearchDiagnostics {
  event: string;
  query: string;
  provider: string;
  resultCount: number;
  localCount: number;
  providerCount: number;
  fallbackUsed: boolean;
  duplicatesRemoved: number;
  removedDuringValidation: number;
  durationMs: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  paginated: boolean;
  error?: string;
}

export interface HistoryEntry {
  track: Track;
  position: number;
  duration: number;
  playedAt: string;
}

export interface TrendingCategory {
  id: string;
  label: string;
  emoji: string;
}

/** A music catalogue the app can search. */
export interface ProviderInfo {
  id: string;
  label: string;
  audio: 'full' | 'preview' | 'metadata';
  enabled: boolean;
}

export interface PlaylistRequest {
  prompt: string;
  moodId: string | null;
  activity: string | null;
  languages: string[];
  genres: string[];
  keywords: string[];
  energy: 'low' | 'mid' | 'high' | null;
  bpmRange?: { min: number; max: number };
  queries: string[];
  matched: string[];
}
