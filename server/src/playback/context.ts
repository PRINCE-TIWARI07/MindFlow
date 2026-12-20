/**
 * Playback context helpers.
 *
 * A playback session always has exactly one context. The context is the
 * contract that keeps automatic recommendations honest:
 *
 *   playlist -> only tracks from that playlist
 *   radio    -> similar tracks, ranked by the recommendation engine
 *   mood     -> only tracks that satisfy the mood constraint
 *
 * Manual queue entries (added by the user) sit outside the context and always
 * play first.
 */

import type { AddedBy, PlaybackContext, PlaybackContextType, QueueItem, QueueSource, RepeatMode, Track } from '../types.js';

export const CONTEXT_LABELS: Record<PlaybackContextType, string> = {
  playlist: 'Playlist',
  radio: 'Radio',
  mood: 'Mood',
};

export function contextLabel(context: PlaybackContext | null): string {
  if (!context) return 'None';
  if (context.type === 'playlist') return `Playlist`;
  if (context.type === 'radio') return 'Radio';
  return `Mood · ${context.mood}`;
}

export function normalizeContext(
  input: Partial<PlaybackContext> | null | undefined,
  fallback: { shuffle: boolean; repeat: RepeatMode },
): PlaybackContext | null {
  if (!input || !input.type) return null;

  if (input.type === 'playlist') {
    const playlistId = String((input as { playlistId?: string }).playlistId ?? '');
    if (!playlistId) return null;
    return {
      type: 'playlist',
      playlistId,
      shuffle: Boolean((input as { shuffle?: boolean }).shuffle ?? fallback.shuffle),
      repeat: ((input as { repeat?: RepeatMode }).repeat ?? fallback.repeat) as RepeatMode,
    };
  }

  if (input.type === 'radio') {
    const seedSongId = String((input as { seedSongId?: string }).seedSongId ?? '');
    if (!seedSongId) return null;
    return {
      type: 'radio',
      seedSongId,
      shuffle: Boolean((input as { shuffle?: boolean }).shuffle ?? fallback.shuffle),
      repeat: ((input as { repeat?: RepeatMode }).repeat ?? fallback.repeat) as RepeatMode,
    };
  }

  const mood = String((input as { mood?: string }).mood ?? '');
  if (!mood) return null;
  const playlistId = (input as { playlistId?: string }).playlistId;
  const source = ((input as { source?: 'playlist' | 'generated' }).source ?? 'generated') as
    | 'playlist'
    | 'generated';
  return {
    type: 'mood',
    mood,
    ...(playlistId ? { playlistId } : {}),
    source,
    shuffle: Boolean((input as { shuffle?: boolean }).shuffle ?? fallback.shuffle),
    repeat: ((input as { repeat?: RepeatMode }).repeat ?? fallback.repeat) as RepeatMode,
  };
}

export function makeQueueItem(
  track: Track,
  source: QueueSource,
  addedBy: AddedBy = 'system',
): QueueItem {
  return { songId: track.id, source, addedBy, track };
}

/** Manual entries are the ones the user explicitly asked for. */
export function isManual(item: QueueItem): boolean {
  return item.source === 'manual' || item.addedBy === 'user';
}

export function manualItems(queue: QueueItem[]): QueueItem[] {
  return queue.filter(isManual);
}

export function automaticItems(queue: QueueItem[]): QueueItem[] {
  return queue.filter((item) => !isManual(item));
}

/** A queue entry is playable when it has a real, streamable audio source. */
export function isPlayable(track: Track | undefined | null): boolean {
  if (!track) return false;
  if (!track.id || !track.title) return false;
  if (!track.streamUrl) return false;
  if (track.isStreamable === false) return false;
  return track.duration === 0 || (track.duration >= 20 && track.duration <= 3600);
}
