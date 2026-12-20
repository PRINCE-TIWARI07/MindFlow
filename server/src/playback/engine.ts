/**
 * The next-song selection algorithm.
 *
 * The order is fixed and deterministic so it can be tested:
 *
 *   1. manual queue items the user added (their order is preserved)
 *   2. repeat-one replays the current track
 *   3. an automatic queue item that already belongs to the active context
 *   4. a fresh candidate generated inside the active context
 *   5. nothing left -> stop gracefully
 *
 * Context restrictions always win over recommendation scores. A track that
 * does not belong to the active context is never selected automatically.
 */

import { MOOD_BY_ID, analyzeTrack, scoreAgainstMood } from '../moods.js';
import { buildTrack } from '../song.js';
import type { HistoryEntry } from '../playback/state.js';
import type { AddedBy, PlaybackContext, QueueItem, QueueSource, RepeatMode, Track } from '../types.js';
import { isManual, isPlayable } from './context.js';
import { rankForSeed } from './recommender.js';

export interface EngineEnvironment {
  getContext(): PlaybackContext | null;
  getQueue(): QueueItem[];
  getCurrent(): Track | null;
  getRepeat(): RepeatMode;
  getShuffle(): boolean;
  getHistory(): HistoryEntry[];
  getPlaylistTracks(playlistId: string): Promise<Track[]>;
  getMoodCandidates(mood: string, exclude: string[]): Promise<Track[]>;
  getRadioCandidates(seed: Track, exclude: string[]): Promise<Track[]>;
  getTrackById?(id: string): Promise<Track | null>;
  random?(): number;
  recordPlayback?(track: Track): void;
}

export interface NextDecision {
  track: Track | null;
  source: QueueSource;
  addedBy: AddedBy;
  reason: string;
  stopped: boolean;
  /** True when the decision came from the queue rather than a fresh candidate. */
  fromQueue: boolean;
}

const STOPPED: NextDecision = {
  track: null,
  source: 'radio',
  addedBy: 'system',
  reason: 'nothing left to play',
  stopped: true,
  fromQueue: false,
};

function artistKey(track: Track): string {
  return (track.artistId || track.artist || '').toLowerCase();
}

function historyIds(history: HistoryEntry[]): Set<string> {
  return new Set(history.map((entry) => entry.track.id));
}

/** Queue items that belong to the active context. */
function contextEligibleSources(context: PlaybackContext | null): QueueSource[] | null {
  if (!context) return null;
  if (context.type === 'playlist') return ['playlist'];
  if (context.type === 'radio') return ['radio'];
  return ['mood'];
}

export async function selectNextTrack(env: EngineEnvironment): Promise<NextDecision> {
  const context = env.getContext();
  const queue = env.getQueue();
  const current = env.getCurrent();
  const repeat = env.getRepeat();
  const shuffle = env.getShuffle();
  const history = env.getHistory();
  const played = historyIds(history);
  const random = env.random ?? Math.random;

  const queuedIds = new Set(queue.map((item) => item.songId));
  if (current) queuedIds.add(current.id);

  // 1. Manual queue items come first and keep the order the user chose.
  const manual = queue.find((item) => isManual(item) && isPlayable(item.track));
  if (manual) {
    env.recordPlayback?.(manual.track);
    return {
      track: manual.track,
      source: 'manual',
      addedBy: 'user',
      reason: 'manual queue',
      stopped: false,
      fromQueue: true,
    };
  }

  // 2. Repeat one replays the current track.
  if (repeat === 'one' && current && isPlayable(current)) {
    env.recordPlayback?.(current);
    return {
      track: current,
      source: 'playlist',
      addedBy: 'system',
      reason: 'repeat one',
      stopped: false,
      fromQueue: false,
    };
  }

  // 3. Automatic items that are already queued for the active context.
  const allowedSources = contextEligibleSources(context);
  const queued = queue.find(
    (item) =>
      !isManual(item) &&
      isPlayable(item.track) &&
      (!allowedSources || allowedSources.includes(item.source)) &&
      !played.has(item.songId),
  );
  if (queued) {
    env.recordPlayback?.(queued.track);
    return {
      track: queued.track,
      source: queued.source,
      addedBy: queued.addedBy,
      reason: `queued (${queued.source})`,
      stopped: false,
      fromQueue: true,
    };
  }

  // 4. A fresh candidate, generated inside the active context.
  const candidate = await generateCandidate(env, {
    context,
    current,
    shuffle,
    random,
    history,
    exclude: queuedIds,
  });

  if (!candidate) {
    return { ...STOPPED, reason: describeStop(context, repeat) };
  }

  env.recordPlayback?.(candidate.track);
  return {
    track: candidate.track,
    source: candidate.source,
    addedBy: 'system',
    reason: candidate.reason,
    stopped: false,
    fromQueue: false,
  };
}

function describeStop(context: PlaybackContext | null, repeat: RepeatMode): string {
  if (repeat === 'off') return 'end of the queue — repeat is off';
  if (context?.type === 'playlist') return 'end of the playlist';
  if (context?.type === 'mood') return 'no more songs for this mood';
  if (context?.type === 'radio') return 'no more recommendations';
  return 'nothing left to play';
}

interface CandidateContext {
  context: PlaybackContext | null;
  current: Track | null;
  shuffle: boolean;
  random: () => number;
  history: HistoryEntry[];
  exclude: Set<string>;
}

async function generateCandidate(
  env: EngineEnvironment,
  options: CandidateContext,
): Promise<{ track: Track; source: QueueSource; reason: string } | null> {
  const { context, current, shuffle, random, history, exclude } = options;
  const contextMood = context?.type === 'mood' ? context.mood : null;

  if (context?.type === 'playlist') {
    const playlistTracks = await env.getPlaylistTracks(context.playlistId);
    const eligible = playlistTracks.filter(
      (track) =>
        isPlayable(track) &&
        !exclude.has(track.id) &&
        !history.some((entry) => entry.track.id === track.id),
    );
    if (!eligible.length) return null;
    const picked = shuffle ? eligible[Math.floor(random() * eligible.length)] : eligible[0];
    return { track: picked, source: 'playlist', reason: 'next playlist track' };
  }

  if (context?.type === 'mood') {
    const mood = MOOD_BY_ID.get(context.mood);
    const candidates = await env.getMoodCandidates(context.mood, [...exclude]);
    const eligible = candidates.filter((track) => {
      if (!isPlayable(track) || exclude.has(track.id)) return false;
      // Mood constraints override everything: the track has to look like the
      // mood, not merely sit in the mood's pool. Popularity is ignored here
      // because it is only ever a tie-breaker.
      if (!mood) return true;
      return scoreAgainstMood(track, mood, { popularity: false }).score > 0;
    });
    if (!eligible.length) return null;
    const picked = shuffle ? eligible[Math.floor(random() * eligible.length)] : eligible[0];
    return { track: picked, source: 'mood', reason: `matches the ${context.mood} mood` };
  }

  // Radio context (and the no-context fallback) use the hybrid ranker.
  const seed = current ?? (await resolveRadioSeed(env, context));

  if (!seed) return null;

  const candidates = await env.getRadioCandidates(seed, [...exclude]);

  const ranked = rankForSeed(
    seed,
    candidates,
    {
      artists: history.map((entry) => entry.track.artist),
      genres: history.map((entry) => entry.track.genre ?? ''),
      moods: history.map((entry) => entry.track.mood ?? ''),
    },
    contextMood ?? safeMoodOf(seed),
    exclude,
    { artistCap: 2, limit: 20 },
  );

  const best = ranked[0];
  if (!best) return null;
  return {
    track: best.track,
    source: 'radio',
    reason: best.reasons[0] ?? 'radio recommendation',
  };
}

/** The mood of a track, or null when it cannot be worked out. */
function safeMoodOf(track: Track): string | null {
  try {
    return analyzeTrack(track).moodId;
  } catch {
    return null;
  }
}

/** Placeholder used only to look a radio seed up in the candidate pool. */
const seedStub: Track = buildTrack({
  id: '',
  provider: 'audius',
  providerTrackId: '',
  title: '',
  artist: '',
});

async function resolveRadioSeed(
  env: EngineEnvironment,
  context: PlaybackContext | null,
): Promise<Track | null> {
  if (context?.type !== 'radio') return null;
  if (env.getTrackById) return env.getTrackById(context.seedSongId);
  const candidates = await env.getRadioCandidates(
    {
      ...seedStub,
      id: context.seedSongId,
    },
    [],
  );
  return candidates.find((track) => track.id === context.seedSongId) ?? null;
}

/**
 * Build the queue for a context. Automatic entries are appended after the
 * manual ones, and manual entries are never removed by a refresh.
 */
export function buildQueue(
  tracks: Track[],
  source: QueueSource,
  options?: { addedBy?: AddedBy; existing?: QueueItem[] },
): QueueItem[] {
  const existing = options?.existing ?? [];
  const manual = existing.filter(isManual);
  const seen = new Set(manual.map((item) => item.songId));
  const added: QueueItem[] = [];

  for (const track of tracks) {
    if (!track.id || seen.has(track.id)) continue;
    if (!isPlayable(track)) continue;
    seen.add(track.id);
    added.push({ songId: track.id, source, addedBy: options?.addedBy ?? 'system', track });
  }

  return [...manual, ...added];
}

/** Keep manual entries, drop the automatic ones — used when the context changes. */
export function manualOnly(queue: QueueItem[]): QueueItem[] {
  return queue.filter(isManual);
}

export { artistKey };
