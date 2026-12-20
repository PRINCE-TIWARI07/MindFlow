/**
 * Browser playback failures.
 *
 * The browser blocks autoplay, refuses an unsupported source or fails to
 * load the audio. These are different problems with different fixes, so they
 * are told apart instead of showing one generic message.
 */

export type PlaybackErrorKind =
  | 'autoplay-blocked'
  | 'unsupported-source'
  | 'network'
  | 'aborted'
  | 'decode'
  | 'unknown';

export interface PlaybackFailure {
  kind: PlaybackErrorKind;
  message: string;
  /** True when the user can simply press play again. */
  retryable: boolean;
  /** True when the track should be skipped instead of retried. */
  skip: boolean;
}

const MESSAGES: Record<PlaybackErrorKind, { message: string; retryable: boolean; skip: boolean }> = {
  'autoplay-blocked': {
    message: 'Playback was blocked — press play to start.',
    retryable: true,
    skip: false,
  },
  'unsupported-source': {
    message: 'This audio source cannot be played in this browser.',
    retryable: false,
    skip: true,
  },
  network: {
    message: 'Could not load the audio — check your connection.',
    retryable: true,
    skip: true,
  },
  aborted: {
    message: 'Playback was interrupted.',
    retryable: true,
    skip: false,
  },
  decode: {
    message: 'This audio file could not be decoded.',
    retryable: false,
    skip: true,
  },
  unknown: {
    message: 'Unable to play this track.',
    retryable: true,
    skip: false,
  },
};

/** Classify a rejected `audio.play()` promise. */
export function classifyPlaybackError(error: unknown): PlaybackFailure {
  const kind = errorKind(error);
  return { kind, ...MESSAGES[kind] };
}

/** Classify a `MediaError` from the audio element itself. */
export function classifyMediaError(code: number): PlaybackFailure {
  const kind: PlaybackErrorKind =
    code === 1 ? 'aborted' : code === 2 ? 'network' : code === 3 ? 'decode' : 'unsupported-source';
  return { kind, ...MESSAGES[kind] };
}

function errorKind(error: unknown): PlaybackErrorKind {
  if (!error) return 'unknown';

  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'autoplay-blocked';
      case 'NotSupportedError':
        return 'unsupported-source';
      case 'AbortError':
        return 'aborted';
      case 'NetworkError':
        return 'network';
      default:
        return 'unknown';
    }
  }

  if (error instanceof Error) {
    if (error.name === 'NotAllowedError') return 'autoplay-blocked';
    if (error.name === 'NotSupportedError') return 'unsupported-source';
    if (error.name === 'AbortError') return 'aborted';
    if (error.name === 'NetworkError') return 'network';
    // A TypeError from play() usually means the source could not be loaded.
    if (error instanceof TypeError) return 'network';
  }

  return 'unknown';
}
