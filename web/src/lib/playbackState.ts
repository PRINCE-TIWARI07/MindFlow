/**
 * The playback state machine.
 *
 * The player is never in a state it did not actually reach: the UI is driven
 * by real playback events, never by the assumption that a play request
 * succeeded.
 *
 *   idle → loading → playing ⇄ paused
 *                  ↘ buffering → playing
 *                  ↘ error → (retry) loading
 *   playing → ended
 */

export type PlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

export interface PlaybackError {
  kind: string;
  message: string;
  retryable: boolean;
}

export interface PlaybackSnapshot {
  status: PlaybackStatus;
  songId: string | null;
  positionMs: number;
  durationMs: number;
  volume: number;
  error: PlaybackError | null;
}

export type PlaybackEvent =
  | { type: 'load'; songId: string }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'buffering' }
  | { type: 'waiting' }
  | { type: 'ended' }
  | { type: 'error'; error: PlaybackError }
  | { type: 'time'; positionMs: number; durationMs?: number }
  | { type: 'volume'; volume: number }
  | { type: 'retry' }
  | { type: 'stop' };

export const initialPlaybackState: PlaybackSnapshot = {
  status: 'idle',
  songId: null,
  positionMs: 0,
  durationMs: 0,
  volume: 0.9,
  error: null,
};

export function playbackReducer(
  state: PlaybackSnapshot,
  event: PlaybackEvent,
): PlaybackSnapshot {
  switch (event.type) {
    case 'load':
      return {
        ...state,
        status: 'loading',
        songId: event.songId,
        positionMs: 0,
        error: null,
      };

    case 'play':
      if (state.status === 'ended') {
        return { ...state, status: 'loading', positionMs: 0, error: null };
      }
      return { ...state, status: 'playing', error: null };

    case 'pause':
      // A pause during loading means the user changed their mind.
      return { ...state, status: 'paused' };

    case 'buffering':
    case 'waiting':
      if (state.status === 'error') return state;
      return { ...state, status: 'buffering' };

    case 'ended':
      return { ...state, status: 'ended', positionMs: state.durationMs };

    case 'error':
      return { ...state, status: 'error', error: event.error };

    case 'time':
      return {
        ...state,
        positionMs: Math.max(0, event.positionMs),
        durationMs: event.durationMs ?? state.durationMs,
      };

    case 'volume':
      return { ...state, volume: Math.min(Math.max(event.volume, 0), 1) };

    case 'retry':
      return { ...state, status: 'loading', error: null };

    case 'stop':
      return {
        ...initialPlaybackState,
        volume: state.volume,
      };

    default:
      return state;
  }
}

/** Is the player producing sound right now? */
export function isAudible(state: PlaybackSnapshot): boolean {
  return state.status === 'playing' || state.status === 'buffering';
}

/** Can the user start the playback again without reloading the page? */
export function canRetry(state: PlaybackSnapshot): boolean {
  return state.status === 'error' && Boolean(state.error?.retryable);
}

/**
 * The operations a player has to offer. The audio element in the browser
 * implements them; the interface keeps the contract explicit.
 */
export interface PlaybackController {
  play(songId: string): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  setVolume(volume: number): void;
  getCurrentPosition(): number;
  getDuration(): number | undefined;
}
