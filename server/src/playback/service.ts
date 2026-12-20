/**
 * Playback service — the glue between the API, the selection engine and the
 * catalogue.
 *
 * The backend owns the playback context and the queue. The browser owns the
 * audio element and asks this service for the next track.
 */

import { getMoodPool } from '../catalog.js';
import { trendingTracks } from '../audius.js';
import { getPlaylist } from '../playlists.js';
import { getTrackFromProviders, searchProviders } from '../providers/index.js';
import { rankForSeed } from './recommender.js';
import { catalogIndex } from '../search/index.js';
import { analyzeTrack } from '../moods.js';
import type { PlaybackContext, QueueItem, Track } from '../types.js';
import { buildQueue, manualOnly, selectNextTrack, type EngineEnvironment } from './engine.js';
import { isPlayable, makeQueueItem, normalizeContext } from './context.js';
import {
  clearQueue,
  enqueue,
  getHistory,
  getState,
  recordProgress,
  removeFromQueue,
  reorderQueue,
  setQueue,
  setContext,
  updateState,
  type HistoryEntry,
  type PlaybackState,
} from './state.js';

const AUTO_QUEUE_SIZE = 5;

function currentTrackFrom(state: PlaybackState, queue: QueueItem[]): Track | null {
  if (state.currentTrack) return state.currentTrack;
  if (!state.currentId) return null;
  const queued = queue.find((item) => item.songId === state.currentId);
  if (queued) return queued.track;
  return null;
}

/** Radio candidates: everything the app knows plus fresh catalogue material. */
export async function getRadioCandidates(seed: Track, exclude: string[]): Promise<Track[]> {
  const excluded = new Set(exclude);
  const collected: Track[] = [];

  for (const track of catalogIndex.all()) {
    if (excluded.has(track.id)) continue;
    if (!isPlayable(track)) continue;
    collected.push(track);
  }

  try {
    const analysis = analyzeTrack(seed);
    const pool = await getMoodPool(analysis.moodId);
    for (const track of pool) {
      if (excluded.has(track.id)) continue;
      if (!isPlayable(track)) continue;
      collected.push(track);
    }
  } catch {
    /* the mood pool is optional */
  }

  // Ask every catalogue for the seed artist and the seed song. This is what
  // pulls tracks from outside the catalogues the app has seen so far.
  const related = await Promise.allSettled([
    searchProviders(`${seed.artist} ${seed.title}`, { limit: 20 }),
    searchProviders(seed.artist, { limit: 20 }),
  ]);
  for (const result of related) {
    if (result.status !== 'fulfilled') continue;
    for (const track of result.value.tracks) {
      if (excluded.has(track.id)) continue;
      if (!isPlayable(track)) continue;
      collected.push(track);
    }
  }

  if (collected.length < 60) {
    try {
      const trending = await trendingTracks(40);
      for (const track of trending) {
        if (excluded.has(track.id)) continue;
        if (!isPlayable(track)) continue;
        collected.push(track);
      }
    } catch {
      /* trending is optional */
    }
  }

  const seen = new Set<string>();
  const unique: Track[] = [];
  for (const track of collected) {
    if (seen.has(track.id)) continue;
    seen.add(track.id);
    unique.push(track);
  }
  return unique;
}

export async function getMoodCandidates(mood: string, exclude: string[]): Promise<Track[]> {
  const excluded = new Set(exclude);
  const pool = await getMoodPool(mood);
  return pool.filter((track) => !excluded.has(track.id) && isPlayable(track));
}

export async function getPlaylistTracks(playlistId: string): Promise<Track[]> {
  const playlist = await getPlaylist(playlistId);
  if (!playlist) return [];
  return playlist.tracks.filter((track) => isPlayable(track));
}

/**
 * The engine environment is async-friendly: the engine reads a snapshot of
 * the state instead of calling the state module repeatedly.
 */
function snapshotEnvironment(snapshot: {
  state: PlaybackState;
  history: HistoryEntry[];
}): EngineEnvironment {
  return {
    getContext: () => snapshot.state.context,
    getQueue: () => snapshot.state.queue,
    getCurrent: () => currentTrackFrom(snapshot.state, snapshot.state.queue),
    getRepeat: () => snapshot.state.repeat,
    getShuffle: () => snapshot.state.shuffle,
    getHistory: () => snapshot.history,
    getPlaylistTracks,
    getMoodCandidates,
    getRadioCandidates,
    getTrackById: async (id: string) => {
      const known = catalogIndex.get(id);
      if (known) return known;
      // The id says which catalogue the track came from.
      const track = await getTrackFromProviders(id);
      if (track) catalogIndex.add(track);
      return track;
    },
  };
}

export interface StartPlaybackOptions {
  track?: Track;
  trackId?: string;
  context?: Partial<PlaybackContext> | null;
  /** Keep the manual queue entries when the context changes. */
  keepManual?: boolean;
}

/**
 * Start playback. The context decides how the queue is built:
 * playlist -> the rest of that playlist, radio -> similar tracks, mood ->
 * tracks that match the mood.
 */
export async function startPlayback(options: StartPlaybackOptions): Promise<{
  state: PlaybackState;
  track: Track | null;
  context: PlaybackContext | null;
}> {
  const state = await getState();

  let track = options.track ?? null;
  if (!track && options.trackId) {
    const known = catalogIndex.get(options.trackId);
    if (known) track = known;
    else {
      track = await getTrackFromProviders(options.trackId);
      if (track) catalogIndex.add(track);
    }
  }

  const context = normalizeContext(options.context ?? null, {
    shuffle: state.shuffle,
    repeat: state.repeat,
  });

  if (!track) {
    const updated = await updateState({ currentId: null, currentTrack: null });
    return { state: updated, track: null, context };
  }

  const nextContext = context ?? {
    type: 'radio',
    seedSongId: track.id,
    shuffle: state.shuffle,
    repeat: state.repeat,
  };

  const queue = await buildQueueForContext(nextContext, track, {
    keepManual: options.keepManual ?? false,
  });

  const updated = await updateState({
    currentId: track.id,
    currentTrack: track,
    context: nextContext,
    queue,
    position: 0,
  });

  // Playback events feed the recommendation engine.
  void recordProgress(track, 0, track.duration).catch(() => undefined);

  return { state: updated, track, context: nextContext };
}

async function buildQueueForContext(
  context: PlaybackContext,
  current: Track,
  options: { keepManual: boolean },
): Promise<QueueItem[]> {
  const state = await getState();
  const existing = options.keepManual ? manualOnly(state.queue) : [];

  if (context.type === 'playlist') {
    const tracks = await getPlaylistTracks(context.playlistId);
    const index = tracks.findIndex((track) => track.id === current.id);
    const rest = index >= 0 ? tracks.slice(index + 1) : tracks.filter((t) => t.id !== current.id);
    const ordered = context.shuffle ? shuffleTracks(rest) : rest;
    return buildQueue(ordered, 'playlist', { addedBy: 'system', existing });
  }

  if (context.type === 'mood') {
    const candidates = await getMoodCandidates(context.mood, [current.id]);
    const ordered = context.shuffle ? shuffleTracks(candidates) : candidates;
    return buildQueue(ordered.slice(0, AUTO_QUEUE_SIZE), 'mood', {
      addedBy: 'system',
      existing,
    });
  }

  // Radio — the candidates are ranked exactly like every later radio pick.
  const candidates = await getRadioCandidates(current, [current.id]);
  const history = await getHistory(60);
  const ranked = rankForSeed(
    current,
    candidates,
    {
      artists: history.map((entry) => entry.track.artist),
      genres: history.map((entry) => entry.track.genre ?? ''),
      moods: history.map((entry) => entry.track.mood ?? ''),
    },
    safeMoodOf(current),
    new Set([current.id]),
    { artistCap: 2, limit: AUTO_QUEUE_SIZE * 2 },
  );

  const tracks = ranked.map((entry) => entry.track);
  const ordered = context.shuffle ? shuffleTracks(tracks) : tracks;
  return buildQueue(ordered.slice(0, AUTO_QUEUE_SIZE), 'radio', {
    addedBy: 'system',
    existing,
  });
}

/** The mood of a track, or null when it cannot be worked out. */
function safeMoodOf(track: Track): string | null {
  try {
    return analyzeTrack(track).moodId;
  } catch {
    return null;
  }
}

function shuffleTracks(tracks: Track[]): Track[] {
  const copy = [...tracks];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Switch the playback context and rebuild the automatic queue around it. */
export async function changeContext(
  input: Partial<PlaybackContext> | null,
  options: { keepManual?: boolean } = {},
): Promise<{ state: PlaybackState; context: PlaybackContext | null }> {
  const state = await getState();
  const context = normalizeContext(input, { shuffle: state.shuffle, repeat: state.repeat });
  if (!context) {
    const updated = await setContext(null);
    return { state: updated, context: null };
  }

  const current = currentTrackFrom(state, state.queue);
  const queue = current
    ? await buildQueueForContext(context, current, { keepManual: options.keepManual ?? true })
    : [];

  const updated = await updateState({ context, queue });
  return { state: updated, context };
}

/**
 * Ask for the next track. The queue entry that was played is removed and the
 * next one is selected inside the active context.
 */
export async function nextTrack(): Promise<{
  state: PlaybackState;
  track: Track | null;
  reason: string;
  stopped: boolean;
}> {
  const state = await getState();
  const history = await getHistory(60);
  const env = snapshotEnvironment({ state, history });

  const decision = await selectNextTrack(env);

  if (!decision.track) {
    return { state, track: null, reason: decision.reason, stopped: true };
  }

  const queue = state.queue.filter((item) => item.songId !== decision.track!.id);
  const updated = await updateState({
    currentId: decision.track.id,
    currentTrack: decision.track,
    position: 0,
    queue,
  });

  void recordProgress(decision.track, 0, decision.track.duration).catch(() => undefined);

  return {
    state: updated,
    track: decision.track,
    reason: decision.reason,
    stopped: false,
  };
}

/**
 * Top the automatic queue up without ever touching the manual entries.
 */
export async function refillQueue(size = AUTO_QUEUE_SIZE): Promise<PlaybackState> {
  const state = await getState();
  const manual = manualOnly(state.queue);
  const automatic = state.queue.filter((item) => item.addedBy !== 'user');
  if (automatic.length >= size) return state;

  const context = state.context;
  const current = currentTrackFrom(state, state.queue);
  const missing = size - automatic.length;

  let fresh: QueueItem[] = [];
  if (context?.type === 'mood') {
    const candidates = await getMoodCandidates(context.mood, [
      ...state.queue.map((item) => item.songId),
      ...(current ? [current.id] : []),
    ]);
    fresh = buildQueue(candidates.slice(0, missing), 'mood', { addedBy: 'system' });
  } else if (context?.type === 'radio' && current) {
    const candidates = await getRadioCandidates(current, [
      ...state.queue.map((item) => item.songId),
      current.id,
    ]);
    fresh = buildQueue(candidates.slice(0, missing), 'radio', { addedBy: 'system' });
  } else if (context?.type === 'playlist') {
    const tracks = await getPlaylistTracks(context.playlistId);
    const queued = new Set(state.queue.map((item) => item.songId));
    fresh = buildQueue(
      tracks.filter((track) => !queued.has(track.id)).slice(0, missing),
      'playlist',
      { addedBy: 'system' },
    );
  }

  return setQueue([...manual, ...automatic, ...fresh]);
}

/** Add a track to the queue on behalf of the user. */
export async function addToQueue(
  tracks: Track[],
  options: { position?: 'next' | 'last' } = {},
): Promise<PlaybackState> {
  return enqueue(tracks, { source: 'manual', addedBy: 'user', position: options.position });
}

export async function removeFromQueueById(trackId: string): Promise<PlaybackState> {
  return removeFromQueue(trackId);
}

export async function reorderQueueByIds(ids: string[]): Promise<PlaybackState> {
  return reorderQueue(ids);
}

export async function emptyQueue(): Promise<PlaybackState> {
  return clearQueue();
}

export {
  clearQueue,
  enqueue,
  getHistory,
  getState,
  recordProgress,
  removeFromQueue,
  reorderQueue,
  setQueue,
  setContext,
  updateState,
};
export type { HistoryEntry, PlaybackState };
export { makeQueueItem };
