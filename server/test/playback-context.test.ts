import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isManual, isPlayable, makeQueueItem, normalizeContext } from '../src/playback/context.js';
import { makeTrack, makeUnplayableTrack } from './helpers.js';

const fallback = { shuffle: false, repeat: 'all' as const };

describe('playback context — switching sources', () => {
  it('creates a playlist context', () => {
    const context = normalizeContext({ type: 'playlist', playlistId: 'pl1' }, fallback);
    assert.equal(context?.type, 'playlist');
    assert.equal(context?.type === 'playlist' ? context.playlistId : null, 'pl1');
  });

  it('creates a radio context', () => {
    const context = normalizeContext({ type: 'radio', seedSongId: 'seed' }, fallback);
    assert.equal(context?.type, 'radio');
    assert.equal(context?.type === 'radio' ? context.seedSongId : null, 'seed');
  });

  it('creates a mood context', () => {
    const context = normalizeContext({ type: 'mood', mood: 'sad' }, fallback);
    assert.equal(context?.type, 'mood');
    assert.equal(context?.type === 'mood' ? context.mood : null, 'sad');
  });

  it('rejects a context without the data it needs', () => {
    assert.equal(normalizeContext({ type: 'playlist' }, fallback), null);
    assert.equal(normalizeContext({ type: 'radio' }, fallback), null);
    assert.equal(normalizeContext({ type: 'mood' }, fallback), null);
    assert.equal(normalizeContext(null, fallback), null);
  });

  it('keeps the shuffle and repeat settings of the session', () => {
    const context = normalizeContext(
      { type: 'mood', mood: 'chill' },
      { shuffle: true, repeat: 'one' },
    );
    assert.equal(context?.shuffle, true);
    assert.equal(context?.repeat, 'one');
  });
});

describe('queue items', () => {
  it('marks user entries as manual', () => {
    const track = makeTrack({ id: 't1', title: 'Track' });
    assert.equal(isManual(makeQueueItem(track, 'manual', 'user')), true);
    assert.equal(isManual(makeQueueItem(track, 'radio', 'system')), false);
  });

  it('rejects tracks without a usable audio source', () => {
    assert.equal(isPlayable(makeTrack({ id: 't1', title: 'Track' })), true);
    assert.equal(isPlayable(makeUnplayableTrack('t2', 'Broken')), false);
    assert.equal(isPlayable(null), false);
  });
});
