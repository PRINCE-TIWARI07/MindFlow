import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

const dataDir = await mkdtemp(path.join(tmpdir(), 'moodflow-test-'));
process.env.MOODFLOW_DATA_DIR = dataDir;

const state = await import('../src/playback/state.js');
const { makeTrack } = await import('./helpers.js');

after(async () => {
  const { rm } = await import('node:fs/promises');
  await rm(dataDir, { recursive: true, force: true });
});

describe('playback state — queue entries', () => {
  it('keeps manual entries in front of the automatic ones', async () => {
    await state.clearQueue();
    const manual = makeTrack({ id: 'm1', title: 'Manual' });
    const automatic = makeTrack({ id: 'a1', title: 'Automatic' });

    await state.enqueue([automatic], { source: 'radio', addedBy: 'system' });
    await state.enqueue([manual], { source: 'manual', addedBy: 'user' });

    const { queue } = await state.getState();
    assert.deepEqual(
      queue.map((item) => item.songId),
      ['m1', 'a1'],
    );
  });

  it('never adds the same track twice', async () => {
    await state.clearQueue();
    const track = makeTrack({ id: 'dup', title: 'Duplicate' });

    await state.enqueue([track], { source: 'manual', addedBy: 'user' });
    await state.enqueue([track], { source: 'manual', addedBy: 'user' });

    const { queue } = await state.getState();
    assert.equal(queue.length, 1);
  });

  it('puts a "play next" item at the front of the manual list', async () => {
    await state.clearQueue();
    const first = makeTrack({ id: 'm1', title: 'First' });
    const next = makeTrack({ id: 'm2', title: 'Next' });

    await state.enqueue([first], { source: 'manual', addedBy: 'user' });
    await state.enqueue([next], { source: 'manual', addedBy: 'user', position: 'next' });

    const { queue } = await state.getState();
    assert.deepEqual(
      queue.map((item) => item.songId),
      ['m2', 'm1'],
    );
  });

  it('reorders the queue', async () => {
    await state.clearQueue();
    const a = makeTrack({ id: 'a', title: 'A' });
    const b = makeTrack({ id: 'b', title: 'B' });
    const c = makeTrack({ id: 'c', title: 'C' });

    await state.enqueue([a, b, c], { source: 'manual', addedBy: 'user' });
    const updated = await state.reorderQueue(['c', 'a', 'b']);

    assert.deepEqual(
      updated.queue.map((item) => item.songId),
      ['c', 'a', 'b'],
    );
  });

  it('removes a queued song', async () => {
    await state.clearQueue();
    const a = makeTrack({ id: 'a', title: 'A' });
    const b = makeTrack({ id: 'b', title: 'B' });

    await state.enqueue([a, b], { source: 'manual', addedBy: 'user' });
    const updated = await state.removeFromQueue('a');

    assert.deepEqual(
      updated.queue.map((item) => item.songId),
      ['b'],
    );
  });

  it('stores the playback context', async () => {
    await state.setContext({ type: 'mood', mood: 'sad', source: 'generated', shuffle: false, repeat: 'all' });
    const { context } = await state.getState();
    assert.equal(context?.type, 'mood');
  });
});

describe('playback state — persistence', () => {
  it('migrates the old queue format (bare tracks)', async () => {
    const track = makeTrack({ id: 'legacy', title: 'Legacy track' });
    await writeFile(
      path.join(dataDir, 'playback.json'),
      JSON.stringify({
        state: {
          queue: [track],
          repeat: 'all',
          shuffle: false,
          currentId: null,
          position: 0,
          volume: 0.9,
          updatedAt: new Date().toISOString(),
        },
        history: [],
      }),
      'utf8',
    );

    // Force a re-read by touching the file.
    const { queue } = await state.getState();
    assert.equal(queue.length, 1);
    assert.equal(queue[0].songId, 'legacy');
    assert.equal(queue[0].source, 'manual');
  });

  it('writes the queue to disk', async () => {
    await state.clearQueue();
    const track = makeTrack({ id: 'persisted', title: 'Persisted' });
    await state.enqueue([track], { source: 'manual', addedBy: 'user' });

    const raw = await readFile(path.join(dataDir, 'playback.json'), 'utf8');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.state.queue[0].songId, 'persisted');
    assert.equal(parsed.state.queue[0].addedBy, 'user');
  });
});

describe('playback state — history', () => {
  it('keeps the most recent position per track', async () => {
    const track = makeTrack({ id: 'h1', title: 'History' });
    await state.recordProgress(track, 30, 200);
    await state.recordProgress(track, 90, 200);

    const history = await state.getHistory(10);
    const entry = history.find((item) => item.track.id === 'h1');
    assert.equal(entry?.position, 90);
  });

  it('puts the newest entry first', async () => {
    const first = makeTrack({ id: 'h1', title: 'First' });
    const second = makeTrack({ id: 'h2', title: 'Second' });
    await state.recordProgress(first, 0, 100);
    await state.recordProgress(second, 0, 100);

    const history = await state.getHistory(10);
    assert.equal(history[0].track.id, 'h2');
  });
});
