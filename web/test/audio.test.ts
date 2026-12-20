import { describe, expect, it } from 'vitest';
import { classifyMediaError, classifyPlaybackError } from '../src/lib/audio';

describe('playback failures', () => {
  it('tells an autoplay restriction apart from a broken source', () => {
    const blocked = classifyPlaybackError(
      new DOMException('blocked', 'NotAllowedError'),
    );
    const unsupported = classifyPlaybackError(
      new DOMException('nope', 'NotSupportedError'),
    );

    expect(blocked.kind).toBe('autoplay-blocked');
    expect(blocked.retryable).toBe(true);
    expect(blocked.skip).toBe(false);

    expect(unsupported.kind).toBe('unsupported-source');
    expect(unsupported.retryable).toBe(false);
    expect(unsupported.skip).toBe(true);
  });

  it('treats a network failure as worth skipping', () => {
    const network = classifyPlaybackError(new TypeError('Failed to fetch'));
    expect(network.kind).toBe('network');
    expect(network.skip).toBe(true);
  });

  it('never says a blocked playback is playing', () => {
    const blocked = classifyPlaybackError(new DOMException('blocked', 'NotAllowedError'));
    expect(blocked.message).toMatch(/press play/i);
  });

  it('reads the media error of the audio element', () => {
    expect(classifyMediaError(2).kind).toBe('network');
    expect(classifyMediaError(3).kind).toBe('decode');
    expect(classifyMediaError(4).kind).toBe('unsupported-source');
    expect(classifyMediaError(1).kind).toBe('aborted');
  });

  it('falls back to a generic failure for anything unknown', () => {
    const unknown = classifyPlaybackError(new Error('who knows'));
    expect(unknown.kind).toBe('unknown');
    expect(unknown.message.length).toBeGreaterThan(0);
  });
});
