import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildQueue, selectNextTrack, type EngineEnvironment } from '../src/playback/engine.js';
import type { PlaybackContext, QueueItem, RepeatMode, Track } from '../src/types.js';
import type { HistoryEntry } from '../src/playback/state.js';
import { makeTrack, makeUnplayableTrack } from './helpers.js';

interface Harness {
  env: EngineEnvironment;
  state: {
    context: PlaybackContext | null;
    queue: QueueItem[];
    current: Track | null;
    repeat: RepeatMode;
    shuffle: boolean;
    history: HistoryEntry[];
  };
  playlistTracks: Map<string, Track[]>;
  moodTracks: Map<string, Track[]>;
  radioTracks: Track[];
  played: Track[];
}

function harness(options: {
  context?: PlaybackContext | null;
  queue?: QueueItem[];
  current?: Track | null;
  repeat?: RepeatMode;
  shuffle?: boolean;
  history?: HistoryEntry[];
  playlistTracks?: Record<string, Track[]>;
  moodTracks?: Record<string, Track[]>;
  radioTracks?: Track[];
  random?: () => number;
} = {}): Harness {
  const state = {
    context: options.context ?? null,
    queue: options.queue ?? [],
    current: options.current ?? null,
    repeat: options.repeat ?? ('off' as RepeatMode),
    shuffle: options.shuffle ?? false,
    history: options.history ?? [],
  };

  const playlistTracks = new Map(Object.entries(options.playlistTracks ?? {}));
  const moodTracks = new Map(Object.entries(options.moodTracks ?? {}));
  const radioTracks = options.radioTracks ?? [];
  const played: Track[] = [];

  const env: EngineEnvironment = {
    getContext: () => state.context,
    getQueue: () => state.queue,
    getCurrent: () => state.current,
    getRepeat: () => state.repeat,
    getShuffle: () => state.shuffle,
    getHistory: () => state.history,
    getPlaylistTracks: async (id) => playlistTracks.get(id) ?? [],
    getMoodCandidates: async (mood) => moodTracks.get(mood) ?? [],
    getRadioCandidates: async (_seed, exclude) =>
      radioTracks.filter((track) => !exclude.includes(track.id)),
    getTrackById: async (id) => radioTracks.find((track) => track.id === id) ?? null,
    recordPlayback: (track) => played.push(track),
    ...(options.random ? { random: options.random } : {}),
  };

  return { env, state, playlistTracks, moodTracks, radioTracks, played };
}

function historyOf(tracks: Track[]): HistoryEntry[] {
  return tracks.map((track) => ({
    track,
    position: 0,
    duration: track.duration,
    playedAt: '2024-01-01T00:00:00.000Z',
  }));
}

describe('queue engine — manual queue priority', () => {
  it('plays manual queue items before automatic recommendations', async () => {
    const manual = makeTrack({ id: 'm1', title: 'Manual pick' });
    const automatic = makeTrack({ id: 'a1', title: 'Automatic pick' });
    const radio = makeTrack({ id: 'r1', title: 'Radio pick' });

    const h = harness({
      context: { type: 'radio', seedSongId: 'seed', shuffle: false, repeat: 'off' },
      queue: [
        { songId: automatic.id, source: 'radio', addedBy: 'system', track: automatic },
        { songId: manual.id, source: 'manual', addedBy: 'user', track: manual },
      ],
      radioTracks: [radio],
    });

    const decision = await selectNextTrack(h.env);

    assert.equal(decision.track?.id, manual.id);
    assert.equal(decision.source, 'manual');
    assert.equal(decision.fromQueue, true);
  });

  it('keeps the order the user chose for manual items', async () => {
    const first = makeTrack({ id: 'm1', title: 'First' });
    const second = makeTrack({ id: 'm2', title: 'Second' });

    const h = harness({
      queue: [
        { songId: first.id, source: 'manual', addedBy: 'user', track: first },
        { songId: second.id, source: 'manual', addedBy: 'user', track: second },
      ],
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, first.id);
  });
});

describe('queue engine — repeat modes', () => {
  it('repeat one replays the current track', async () => {
    const current = makeTrack({ id: 'c1', title: 'Current' });
    const h = harness({ current, repeat: 'one' });

    const decision = await selectNextTrack(h.env);

    assert.equal(decision.track?.id, current.id);
    assert.equal(decision.reason, 'repeat one');
  });

  it('repeat all keeps generating inside the context', async () => {
    const current = makeTrack({ id: 'c1', title: 'Current' });
    const radio = makeTrack({ id: 'r1', title: 'Radio' });
    const h = harness({
      current,
      repeat: 'all',
      context: { type: 'radio', seedSongId: current.id, shuffle: false, repeat: 'all' },
      radioTracks: [radio],
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, radio.id);
  });

  it('repeat off stops when nothing is left', async () => {
    const h = harness({ repeat: 'off' });
    const decision = await selectNextTrack(h.env);

    assert.equal(decision.track, null);
    assert.equal(decision.stopped, true);
    assert.match(decision.reason, /repeat is off/);
  });
});

describe('queue engine — playlist context', () => {
  const playlistTracks = [
    makeTrack({ id: 'p1', title: 'Heeriye', artist: 'A' }),
    makeTrack({ id: 'p2', title: 'O Maahi', artist: 'B' }),
    makeTrack({ id: 'p3', title: 'Apna Bana Le', artist: 'C' }),
    makeTrack({ id: 'p4', title: 'Ranjha', artist: 'D' }),
  ];

  it('keeps playback inside the playlist and preserves the order', async () => {
    const h = harness({
      context: { type: 'playlist', playlistId: 'pl1', shuffle: false, repeat: 'all' },
      playlistTracks: { pl1: playlistTracks },
      history: historyOf([playlistTracks[0]]),
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, 'p2');
    assert.equal(decision.source, 'playlist');
  });

  it('never recommends a track outside the playlist', async () => {
    const outsider = makeTrack({ id: 'x1', title: 'Random radio track' });
    const h = harness({
      context: { type: 'playlist', playlistId: 'pl1', shuffle: false, repeat: 'all' },
      playlistTracks: { pl1: playlistTracks },
      radioTracks: [outsider],
      history: historyOf(playlistTracks),
    });

    const decision = await selectNextTrack(h.env);

    // Every playlist track was played already, so playback stops instead of
    // leaking an unrelated track into the playlist queue.
    assert.equal(decision.track, null);
    assert.equal(decision.stopped, true);
  });

  it('shuffle only picks tracks from the active playlist', async () => {
    const outsider = makeTrack({ id: 'x1', title: 'Random radio track' });
    const h = harness({
      context: { type: 'playlist', playlistId: 'pl1', shuffle: true, repeat: 'all' },
      playlistTracks: { pl1: playlistTracks },
      radioTracks: [outsider],
      random: () => 0.5,
    });

    const decision = await selectNextTrack(h.env);
    assert.ok(decision.track);
    assert.ok(playlistTracks.some((track) => track.id === decision.track!.id));
  });

  it('repeat one replays the current playlist track', async () => {
    const current = playlistTracks[0];
    const h = harness({
      current,
      repeat: 'one',
      context: { type: 'playlist', playlistId: 'pl1', shuffle: false, repeat: 'one' },
      playlistTracks: { pl1: playlistTracks },
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, current.id);
    assert.equal(decision.reason, 'repeat one');
  });

  it('shuffle in radio mode still picks a candidate', async () => {
    const current = makeTrack({ id: 'c1', title: 'Current', artist: 'Artist A' });
    const a = makeTrack({ id: 'a', title: 'A', artist: 'Artist B' });
    const b = makeTrack({ id: 'b', title: 'B', artist: 'Artist C' });

    const h = harness({
      current,
      shuffle: true,
      context: { type: 'radio', seedSongId: current.id, shuffle: true, repeat: 'all' },
      radioTracks: [a, b],
      random: () => 0.99,
    });

    const decision = await selectNextTrack(h.env);
    assert.ok(decision.track);
    assert.equal(decision.source, 'radio');
  });
});

describe('queue engine — radio context', () => {
  it('recommends a similar track for a standalone song', async () => {
    const seed = makeTrack({
      id: 's1',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      genre: 'Bollywood',
      mood: 'Romantic',
      tags: ['love', 'romantic'],
    });
    const similar = makeTrack({
      id: 's2',
      title: 'Heeriye',
      artist: 'Shrijit',
      genre: 'Bollywood',
      mood: 'Romantic',
      tags: ['love'],
    });
    const unrelated = makeTrack({
      id: 's3',
      title: 'Workout Anthem',
      artist: 'DJ Blaze',
      genre: 'Electronic',
      mood: 'Energetic',
      tags: ['workout'],
    });

    const h = harness({
      current: seed,
      context: { type: 'radio', seedSongId: seed.id, shuffle: false, repeat: 'all' },
      radioTracks: [similar, unrelated],
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, similar.id);
    assert.equal(decision.source, 'radio');
  });

  it('uses the listening history to prefer known artists', async () => {
    const seed = makeTrack({ id: 's1', title: 'Seed', artist: 'Artist A', genre: 'Pop' });
    const known = makeTrack({ id: 'k1', title: 'Known', artist: 'Artist B', genre: 'Pop' });
    const unknown = makeTrack({ id: 'u1', title: 'Unknown', artist: 'Artist Z', genre: 'Pop' });

    const h = harness({
      current: seed,
      context: { type: 'radio', seedSongId: seed.id, shuffle: false, repeat: 'all' },
      radioTracks: [unknown, known],
      history: historyOf([makeTrack({ id: 'h1', title: 'Old', artist: 'Artist B', genre: 'Pop' })]),
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, known.id);
  });
});

describe('queue engine — mood context', () => {
  it('only selects tracks that satisfy the mood', async () => {
    const romantic = makeTrack({
      id: 'r1',
      title: 'Love Song',
      mood: 'Romantic',
      tags: ['love'],
    });
    const party = makeTrack({
      id: 'pa1',
      title: 'Party Anthem',
      mood: 'Party',
      tags: ['club'],
    });

    const h = harness({
      context: { type: 'mood', mood: 'romantic', source: 'generated', shuffle: false, repeat: 'all' },
      moodTracks: { romantic: [romantic, party] },
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, 'r1');
    assert.equal(decision.source, 'mood');
  });

  it('stops when the mood has no matching track left', async () => {
    const party = makeTrack({ id: 'pa1', title: 'Party Anthem', mood: 'Party' });
    const h = harness({
      context: { type: 'mood', mood: 'romantic', source: 'generated', shuffle: false, repeat: 'all' },
      moodTracks: { romantic: [party] },
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track, null);
    assert.equal(decision.stopped, true);
  });
});

describe('queue engine — safety', () => {
  it('skips tracks whose audio source is unusable', async () => {
    const broken = makeUnplayableTrack('b1', 'Broken source');
    const good = makeTrack({ id: 'g1', title: 'Good' });

    const h = harness({
      queue: [
        { songId: broken.id, source: 'radio', addedBy: 'system', track: broken },
        { songId: good.id, source: 'radio', addedBy: 'system', track: good },
      ],
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, 'g1');
  });

  it('plays a queued automatic item before generating a new candidate', async () => {
    const queued = makeTrack({ id: 'q1', title: 'Queued' });
    const fresh = makeTrack({ id: 'f1', title: 'Fresh' });
    const current = makeTrack({ id: 'c1', title: 'Current' });

    const h = harness({
      current,
      context: { type: 'radio', seedSongId: current.id, shuffle: false, repeat: 'all' },
      queue: [{ songId: queued.id, source: 'radio', addedBy: 'system', track: queued }],
      radioTracks: [queued, fresh],
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track?.id, queued.id);
    assert.equal(decision.fromQueue, true);
  });

  it('excludes tracks that are already queued when generating a candidate', async () => {
    const queued = makeTrack({ id: 'q1', title: 'Queued' });
    const fresh = makeTrack({ id: 'f1', title: 'Fresh' });
    const current = makeTrack({ id: 'c1', title: 'Current' });

    const h = harness({
      current,
      // Playlist context: the queued radio item does not belong to the
      // context, so it must not be played and must not be picked again.
      context: { type: 'playlist', playlistId: 'pl1', shuffle: false, repeat: 'all' },
      queue: [{ songId: queued.id, source: 'radio', addedBy: 'system', track: queued }],
      playlistTracks: { pl1: [] },
      radioTracks: [queued, fresh],
    });

    const decision = await selectNextTrack(h.env);
    assert.equal(decision.track, null);
  });

  it('records the playback event', async () => {
    const current = makeTrack({ id: 'c1', title: 'Current' });
    const h = harness({ current, repeat: 'one' });

    await selectNextTrack(h.env);
    assert.equal(h.played.length, 1);
    assert.equal(h.played[0].id, 'c1');
  });
});

describe('queue building', () => {
  it('keeps manual entries when the automatic queue is rebuilt', () => {
    const manual = makeTrack({ id: 'm1', title: 'Manual' });
    const old = makeTrack({ id: 'o1', title: 'Old automatic' });
    const fresh = makeTrack({ id: 'f1', title: 'Fresh automatic' });

    const existing: QueueItem[] = [
      { songId: manual.id, source: 'manual', addedBy: 'user', track: manual },
      { songId: old.id, source: 'radio', addedBy: 'system', track: old },
    ];

    const queue = buildQueue([fresh], 'radio', { addedBy: 'system', existing });

    assert.deepEqual(
      queue.map((item) => item.songId),
      ['m1', 'f1'],
    );
  });

  it('does not add the same track twice', () => {
    const track = makeTrack({ id: 'd1', title: 'Duplicate' });
    const queue = buildQueue([track, track], 'radio');
    assert.equal(queue.length, 1);
  });

  it('never queues an unplayable track', () => {
    const broken = makeUnplayableTrack('b1', 'Broken');
    const queue = buildQueue([broken], 'radio');
    assert.equal(queue.length, 0);
  });
});
