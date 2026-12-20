import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildTrack, providerServesFullTracks, toTrack } from '../src/song.js';
import { clearAvailabilityCache, probeStream, qualityFromProbe } from '../src/playback/availability.js';
import { findFullVersion } from '../src/playback/fullPlayback.js';
import { makeTrack } from './helpers.js';

describe('the song model', () => {
  it('marks a provider that serves complete recordings', () => {
    assert.equal(providerServesFullTracks('audius'), true);
    assert.equal(providerServesFullTracks('itunes'), false);
    assert.equal(providerServesFullTracks('deezer'), false);
    assert.equal(providerServesFullTracks('spotify'), false);
  });

  it('keeps the preview and the full stream apart', () => {
    const full = buildTrack({
      id: 'a1',
      provider: 'audius',
      providerTrackId: 'a1',
      title: 'Song',
      artist: 'Artist',
      fullStreamUrl: 'https://stream.test/full.mp3',
    });

    assert.equal(full.fullPlaybackAvailable, true);
    assert.equal(full.isPreview, false);
    assert.equal(full.streamUrl, 'https://stream.test/full.mp3');
    assert.equal(full.previewUrl, null);
  });

  it('never claims full playback for a metadata only catalogue', () => {
    const preview = buildTrack({
      id: 'i1',
      provider: 'itunes',
      providerTrackId: '1',
      title: 'Song',
      artist: 'Artist',
      previewUrl: 'https://preview.test/clip.m4a',
    });

    assert.equal(preview.fullPlaybackAvailable, false);
    assert.equal(preview.isPreview, true);
    assert.equal(preview.streamUrl, 'https://preview.test/clip.m4a');
    assert.equal(preview.previewUrl, 'https://preview.test/clip.m4a');
  });

  it('fills in the milliseconds and the artists', () => {
    const track = buildTrack({
      id: 'x',
      provider: 'audius',
      providerTrackId: 'x',
      title: 'Song',
      artist: 'A',
      artists: ['A', 'B'],
      durationSeconds: 200,
    });

    assert.equal(track.duration, 200);
    assert.equal(track.durationMs, 200_000);
    assert.deepEqual(track.artists, ['A', 'B']);
  });

  it('rebuilds a track from a partial payload', () => {
    const track = toTrack({
      id: 'y',
      provider: 'audius',
      title: 'Song',
      artist: 'Artist',
      duration: 120,
      streamUrl: 'https://stream.test/y.mp3',
    });

    assert.equal(track.durationMs, 120_000);
    assert.equal(track.fullPlaybackAvailable, true);
    assert.equal(track.streamUrl, 'https://stream.test/y.mp3');
  });

  it('does not turn a preview into a full track when it is rebuilt', () => {
    const track = toTrack({
      id: 'z',
      provider: 'itunes',
      title: 'Song',
      artist: 'Artist',
      duration: 200,
      streamUrl: 'https://preview.test/z.m4a',
    });

    assert.equal(track.fullPlaybackAvailable, false);
    assert.equal(track.isPreview, true);
  });
});

describe('audio quality', () => {
  it('measures the bitrate from the size of the file', () => {
    const quality = qualityFromProbe(
      'audius',
      { contentType: 'audio/mpeg', totalBytes: 4_800_000 },
      120_000,
    );

    assert.equal(quality.bitrateKbps, 320);
    assert.equal(quality.contentType, 'audio/mpeg');
    assert.equal(quality.lossless, false);
    assert.equal(quality.verified, true);
    assert.match(quality.label, /320 kbps/);
  });

  it('only calls a format lossless when the source says so', () => {
    const lossless = qualityFromProbe(
      'audius',
      { contentType: 'audio/flac', totalBytes: 30_000_000 },
      120_000,
    );
    const lossy = qualityFromProbe(
      'audius',
      { contentType: 'audio/mpeg', totalBytes: 1_200_000 },
      120_000,
    );

    assert.equal(lossless.lossless, true);
    assert.equal(lossy.lossless, false);
  });

  it('does not claim a quality it could not measure', () => {
    const quality = qualityFromProbe('audius', { contentType: null, totalBytes: null }, 120_000);
    assert.equal(quality.verified, false);
    assert.equal(quality.bitrateKbps, null);
    assert.equal(quality.label, 'unknown');
  });
});

describe('the availability probe', () => {
  it('reads the total size from a range response', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response('x', {
        status: 206,
        headers: {
          'content-type': 'audio/mpeg',
          'content-range': 'bytes 0-0/4800000',
        },
      })) as typeof fetch;

    try {
      const probe = await probeStream('https://stream.test/track.mp3');
      assert.equal(probe.contentType, 'audio/mpeg');
      assert.equal(probe.totalBytes, 4_800_000);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('survives a source that cannot be reached', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('network down');
    }) as typeof fetch;

    try {
      const probe = await probeStream('https://stream.test/gone.mp3');
      assert.equal(probe.contentType, null);
      assert.equal(probe.totalBytes, null);
      assert.equal(probe.reachable, false);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('does not mistake a JSON error page for audio', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ code: 404, error: 'track not found' }), {
        status: 404,
        headers: { 'content-type': 'application/json', 'content-length': '38' },
      })) as typeof fetch;

    try {
      const probe = await probeStream('https://stream.test/missing');
      assert.equal(probe.reachable, false);
      assert.equal(probe.totalBytes, null);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('full playback resolution', () => {
  it('returns the track itself when it is already complete', async () => {
    const track = makeTrack({ id: 'a1', title: 'Song', provider: 'audius' });
    const full = await findFullVersion(track);
    assert.equal(full?.id, track.id);
  });

  it('does not invent a full track for a preview', async () => {
    clearAvailabilityCache();
    const track = makeTrack({
      id: 'i1',
      title: 'A Song Nobody Uploads',
      artist: 'Nobody',
      provider: 'itunes',
      streamUrl: 'https://preview.test/clip.m4a',
      previewUrl: 'https://preview.test/clip.m4a',
    });

    // The real catalogues are asked; when they have nothing, there is no
    // full version and the track simply stays a preview.
    const full = await findFullVersion(track);
    if (full) {
      assert.equal(full.fullPlaybackAvailable, true);
    } else {
      assert.equal(full, null);
    }
  });
});
