import type {
  HistoryEntry,
  Mood,
  MoodAnalysis,
  PlaybackAvailability,
  PlaybackContext,
  PlaybackState,
  Playlist,
  PlaylistRequest,
  ProviderInfo,
  QueueItem,
  RepeatMode,
  SearchDiagnostics,
  SearchPagination,
  Track,
  TrendingCategory,
} from './types';

const BASE = '/api/v1';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export const api = {
  moods: () => request<Mood[]>('/moods'),

  providers: () => request<{ providers: ProviderInfo[] }>('/providers'),

  search: (q: string, options: { limit?: number; cursor?: string | null } = {}) => {
    const params = new URLSearchParams({ q, limit: String(options.limit ?? 25) });
    if (options.cursor) params.set('cursor', options.cursor);
    return request<{
      tracks: Track[];
      suggestions: string[];
      pagination: SearchPagination;
      diagnostics: SearchDiagnostics;
    }>(`/search?${params.toString()}`);
  },

  suggest: (q: string) =>
    request<{ suggestions: string[]; tracks: Track[] }>(`/search/suggest?q=${encodeURIComponent(q)}`),

  analyze: (track: Track) =>
    request<{ analysis: MoodAnalysis }>('/analyze', {
      method: 'POST',
      body: JSON.stringify(track),
    }),

  /** The normalized song model for one track. */
  song: (id: string) => request<{ song: Track; analysis: MoodAnalysis }>(`/songs/${id}`),

  /** Whether the audio can really be played, and at what quality. */
  availability: (id: string) =>
    request<{ availability: PlaybackAvailability }>(`/songs/${id}/availability`),

  /** The complete recording, when the catalogue has one. */
  fullVersion: (id: string) =>
    request<{ song: Track | null; available: boolean }>(`/songs/${id}/full-version`),

  queue: (moodId: string, count: number, exclude: string[] = []) =>
    request<{ moodId: string; tracks: Track[] }>(
      `/moods/${moodId}/queue?count=${count}&exclude=${exclude.join(',')}`,
    ),

  suggestions: (moodId: string, limit: number, exclude: string[] = []) =>
    request<{ moodId: string; tracks: Track[] }>(
      `/moods/${moodId}/suggestions?limit=${limit}&exclude=${exclude.join(',')}`,
    ),

  trendingCategories: () => request<{ categories: TrendingCategory[] }>('/trending/categories'),

  trending: (category: string, limit = 10) =>
    request<{ category: string; tracks: Track[] }>(`/trending?category=${category}&limit=${limit}`),

  playbackState: () => request<{ state: PlaybackState }>('/playback/state'),

  setPlaybackState: (patch: Partial<PlaybackState>) =>
    request<{ state: PlaybackState }>('/playback/state', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  /**
   * Start playback for a track. The context decides how the queue is built:
   * a playlist, a radio station or a mood.
   */
  play: (track: Track, context?: Partial<PlaybackContext> | null) =>
    request<{ state: PlaybackState; track: Track; context: PlaybackContext | null }>(
      '/playback/play',
      {
        method: 'POST',
        body: JSON.stringify({ track, context: context ?? null }),
      },
    ),

  playbackContext: () =>
    request<{ context: PlaybackContext | null; label: string }>('/playback/context'),

  setContext: (context: Partial<PlaybackContext>) =>
    request<{ state: PlaybackState; context: PlaybackContext | null }>('/playback/context', {
      method: 'POST',
      body: JSON.stringify({ context }),
    }),

  nextTrack: () =>
    request<{
      state: PlaybackState;
      track: Track | null;
      reason: string;
      stopped: boolean;
    }>('/playback/next', { method: 'POST', body: JSON.stringify({}) }),

  refillQueue: (size = 5) =>
    request<{ state: PlaybackState }>('/playback/queue/refill', {
      method: 'POST',
      body: JSON.stringify({ size }),
    }),

  enqueue: (tracks: Track[], position: 'next' | 'last' = 'last') =>
    request<{ state: PlaybackState }>('/playback/queue', {
      method: 'POST',
      body: JSON.stringify({ tracks, position }),
    }),

  reorderQueue: (ids: string[]) =>
    request<{ state: PlaybackState }>('/playback/queue', {
      method: 'PATCH',
      body: JSON.stringify({ ids }),
    }),

  removeFromQueue: (songId: string) =>
    request<{ state: PlaybackState }>(`/playback/queue/${songId}`, { method: 'DELETE' }),

  clearQueue: () => request<{ state: PlaybackState }>('/playback/queue', { method: 'DELETE' }),

  history: (limit = 30) => request<{ history: HistoryEntry[] }>(`/playback/history?limit=${limit}`),

  reportProgress: (track: Track, position: number, duration: number) =>
    request<{ entry: HistoryEntry }>('/playback/progress', {
      method: 'POST',
      body: JSON.stringify({ track, position, duration }),
    }),

  clearHistory: () => request<{ ok: boolean }>('/playback/history', { method: 'DELETE' }),

  playlists: () => request<{ playlists: Playlist[] }>('/playlists'),

  createPlaylist: (name: string) =>
    request<{ playlist: Playlist }>('/playlists', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  renamePlaylist: (id: string, name: string) =>
    request<{ playlist: Playlist }>(`/playlists/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  deletePlaylist: (id: string) => request<{ ok: boolean }>(`/playlists/${id}`, { method: 'DELETE' }),

  addToPlaylist: (id: string, track: Track) =>
    request<{ playlist: Playlist }>(`/playlists/${id}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ track }),
    }),

  removeFromPlaylist: (id: string, trackId: string) =>
    request<{ playlist: Playlist }>(`/playlists/${id}/tracks/${trackId}`, { method: 'DELETE' }),

  reorderPlaylistTracks: (id: string, ids: string[]) =>
    request<{ playlist: Playlist }>(`/playlists/${id}/tracks`, {
      method: 'PATCH',
      body: JSON.stringify({ ids }),
    }),

  replacePlaylistTrack: (id: string, trackId: string, track: Track) =>
    request<{ playlist: Playlist }>(`/playlists/${id}/tracks/${trackId}`, {
      method: 'PUT',
      body: JSON.stringify({ track }),
    }),

  sharePlaylist: (id: string) =>
    request<{
      share: {
        shareId: string;
        url: string;
        playlist: { id: string; name: string; tracks: Track[] };
      };
    }>(`/playlists/${id}/share`),

  getShare: (id: string) =>
    request<{
      share: {
        shareId: string;
        url: string;
        playlist: { id: string; name: string; tracks: Track[] };
      };
    }>(`/share/${id}`),

  generatePlaylist: (prompt: string, limit = 12) =>
    request<{ playlist: Playlist; request: PlaylistRequest }>('/playlists/generate', {
      method: 'POST',
      body: JSON.stringify({ prompt, limit }),
    }),

  regeneratePlaylist: (id: string) =>
    request<{ playlist: Playlist; reasoning: string[] }>(`/playlists/${id}/regenerate`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  playlistFeedback: (id: string, rating: 'up' | 'down') =>
    request<{ playlist: Playlist }>(`/playlists/${id}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ rating }),
    }),

  discover: () =>
    request<{
      artists: { name: string; count: number }[];
      genres: { genre: string; count: number }[];
    }>('/playlists/discover'),
};

export type { RepeatMode, QueueItem, PlaybackContext };
