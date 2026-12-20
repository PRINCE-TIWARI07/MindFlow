import { describe, expect, it } from 'vitest';
import {
  canRetry,
  initialPlaybackState,
  isAudible,
  playbackReducer,
  type PlaybackSnapshot,
} from '../src/lib/playbackState';

function reduce(events: Parameters<typeof playbackReducer>[1][], start = initialPlaybackState) {
  return events.reduce(playbackReducer, start);
}

describe('the playback state machine', () => {
  it('starts idle', () => {
    expect(initialPlaybackState.status).toBe('idle');
    expect(initialPlaybackState.songId).toBeNull();
    expect(initialPlaybackState.error).toBeNull();
  });

  it('goes from loading to playing', () => {
    const state = reduce([
      { type: 'load', songId: 'a1' },
      { type: 'play' },
    ]);
    expect(state.status).toBe('playing');
    expect(state.songId).toBe('a1');
  });

  it('never reports playing before the audio really plays', () => {
    const loading = reduce([{ type: 'load', songId: 'a1' }]);
    expect(loading.status).toBe('loading');
    expect(isAudible(loading)).toBe(false);
  });

  it('pauses and resumes', () => {
    const state = reduce([
      { type: 'load', songId: 'a1' },
      { type: 'play' },
      { type: 'pause' },
    ]);
    expect(state.status).toBe('paused');
    expect(isAudible(state)).toBe(false);

    const resumed = playbackReducer(state, { type: 'play' });
    expect(resumed.status).toBe('playing');
  });

  it('shows buffering while the network catches up', () => {
    const state = reduce([
      { type: 'load', songId: 'a1' },
      { type: 'play' },
      { type: 'waiting' },
    ]);
    expect(state.status).toBe('buffering');
    expect(isAudible(state)).toBe(true);
  });

  it('goes to ended and starts over from the beginning', () => {
    const ended = reduce([
      { type: 'load', songId: 'a1' },
      { type: 'play' },
      { type: 'ended' },
    ]);
    expect(ended.status).toBe('ended');

    const again = playbackReducer(ended, { type: 'play' });
    expect(again.status).toBe('loading');
    expect(again.positionMs).toBe(0);
  });

  it('keeps the error and the song when playback fails', () => {
    const state = reduce([
      { type: 'load', songId: 'a1' },
      {
        type: 'error',
        error: {
          kind: 'autoplay-blocked',
          message: 'Playback was blocked — press play to start.',
          retryable: true,
        },
      },
    ]);

    expect(state.status).toBe('error');
    expect(state.songId).toBe('a1');
    expect(state.error?.kind).toBe('autoplay-blocked');
    expect(canRetry(state)).toBe(true);
  });

  it('can be retried without reloading the page', () => {
    const failed: PlaybackSnapshot = {
      ...initialPlaybackState,
      status: 'error',
      songId: 'a1',
      error: { kind: 'network', message: 'Could not load the audio.', retryable: true },
    };

    const retried = playbackReducer(failed, { type: 'retry' });
    expect(retried.status).toBe('loading');
    expect(retried.error).toBeNull();
    expect(retried.songId).toBe('a1');
  });

  it('does not offer a retry for a permanent failure', () => {
    const failed: PlaybackSnapshot = {
      ...initialPlaybackState,
      status: 'error',
      error: {
        kind: 'unsupported-source',
        message: 'This audio source cannot be played in this browser.',
        retryable: false,
      },
    };
    expect(canRetry(failed)).toBe(false);
  });

  it('tracks the position and the duration', () => {
    const state = reduce([
      { type: 'load', songId: 'a1' },
      { type: 'time', positionMs: 42_000, durationMs: 200_000 },
    ]);
    expect(state.positionMs).toBe(42_000);
    expect(state.durationMs).toBe(200_000);
  });

  it('clamps the volume', () => {
    expect(playbackReducer(initialPlaybackState, { type: 'volume', volume: 2 }).volume).toBe(1);
    expect(playbackReducer(initialPlaybackState, { type: 'volume', volume: -1 }).volume).toBe(0);
  });

  it('resets everything when the player is stopped', () => {
    const state = reduce([
      { type: 'load', songId: 'a1' },
      { type: 'play' },
      { type: 'volume', volume: 0.5 },
      { type: 'stop' },
    ]);
    expect(state.status).toBe('idle');
    expect(state.songId).toBeNull();
    expect(state.volume).toBe(0.5);
  });
});
