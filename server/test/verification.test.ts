/**
 * End-to-end verification against the real catalogues.
 *
 * These tests talk to Audius / iTunes / Deezer, so they are opt-in:
 *
 *   MOODFLOW_NETWORK_TESTS=1 npm test -w server
 *
 * They prove the things the unit tests cannot: that known songs are really
 * found, that a full track really is longer than a 30 second preview, that a
 * preview-only catalogue is labelled as such, and that pagination really
 * advances through a catalogue.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { itunesProvider } from '../src/providers/itunes.js';
import { audiusProvider } from '../src/providers/audius.js';
import { searchCatalog } from '../src/search/pipeline.js';
import {
  probeStream,
  verifyAvailability,
  type PlaybackAvailability,
} from '../src/playback/availability.js';
import type { Track } from '../src/types.js';
import { foldTitle } from '../src/search/normalize.js';

const enabled = process.env.MOODFLOW_NETWORK_TESTS === '1';
const network = { skip: !enabled ? 'set MOODFLOW_NETWORK_TESTS=1 to run' : false };

describe('verification — catalogue coverage', network, () => {
  const cases = [
    { query: 'Kesariya', title: 'kesariya' },
    { query: 'Bohemian Rhapsody', title: 'bohemian rhapsody' },
    { query: 'Daft Punk', artist: 'daft punk' },
    { query: 'Tum Hi Ho', title: 'tum hi ho' },
  ];

  for (const testCase of cases) {
    it(`finds "${testCase.query}"`, async () => {
      // iTunes carries the richest artist metadata, so it is the reference
      // catalogue for "does search find the song the user means".
      const page = await itunesProvider.search(testCase.query, { limit: 10 });
      assert.ok(
        page.tracks.length > 0,
        `the catalogue returned nothing for "${testCase.query}"`,
      );

      const matched = page.tracks.some((track) => {
        if (testCase.title) return foldTitle(track.title).includes(testCase.title);
        return foldTitle(`${track.artist} ${track.artists.join(' ')}`).includes(
          testCase.artist ?? '',
        );
      });
      assert.ok(
        matched,
        `nothing relevant for "${testCase.query}": ${page.tracks
          .slice(0, 5)
          .map((track) => `${track.title} — ${track.artist}`)
          .join('; ')}`,
      );
    });
  }

  it('the provider fan-out returns results for a known query', async () => {
    const outcome = await searchCatalog('Kesariya', { limit: 10, silent: true });
    assert.ok(outcome.tracks.length >= 3, 'the fan-out returned too few results');
    assert.ok(outcome.diagnostics.providerCount > 0, 'no catalogue contributed');
  });
});

describe('verification — full playback', network, () => {
  it('finds an Audius track that streams the complete recording', async () => {
    const page = await audiusProvider.search('lofi', { limit: 15 });
    assert.ok(page.tracks.length > 0, 'Audius returned no results');

    // Some catalogue entries are unlisted/deleted and their stream 404s, so
    // verify each candidate instead of trusting the metadata flag.
    let verified: {
      track: Track;
      availability: PlaybackAvailability;
    } | null = null;

    for (const track of page.tracks) {
      if (!track.streamUrl || track.duration <= 30) continue;
      const availability = await verifyAvailability(track);
      if (availability.fullPlaybackAvailable && availability.playbackUrl) {
        verified = { track, availability };
        break;
      }
    }

    assert.ok(verified, 'no full-length Audius track could be verified');
    assert.ok(
      (verified.availability.durationMs ?? verified.track.durationMs) > 30_000,
      'the verified track is not longer than a 30 second preview',
    );

    // A 30 second preview at 128 kbps is ~480 kB. A real full track is much
    // bigger — when the CDN exposes the size, prove it.
    const probe = await probeStream(verified.track.streamUrl);
    if (probe.totalBytes !== null) {
      assert.ok(
        probe.totalBytes > 480_000,
        `the audio is only ${probe.totalBytes} bytes — that is a preview, not a full track`,
      );
    }
  });
});

describe('verification — preview-only catalogues', network, () => {
  it('marks iTunes results as previews, never as full tracks', async () => {
    const page = await itunesProvider.search('Kesariya', { limit: 5 });
    assert.ok(page.tracks.length > 0, 'iTunes returned nothing for a known song');

    for (const track of page.tracks) {
      assert.equal(track.provider, 'itunes');
      assert.equal(track.fullPlaybackAvailable, false);
      assert.equal(track.isPreview, true);
      assert.ok(track.streamUrl, 'the preview URL should still be playable');
    }
  });
});

describe('verification — catalogue pagination', network, () => {
  it('advances through a catalogue instead of repeating page one', async () => {
    const first = await itunesProvider.search('love', { limit: 5 });
    assert.ok(first.tracks.length > 0, 'iTunes returned no results');
    assert.ok(first.nextCursor, 'iTunes did not publish a next cursor');

    const second = await itunesProvider.search('love', {
      limit: 5,
      cursor: first.nextCursor,
    });

    const firstIds = new Set(first.tracks.map((track) => track.id));
    const overlap = second.tracks.filter((track) => firstIds.has(track.id));
    assert.equal(overlap.length, 0, 'page two repeated tracks from page one');
  });
});
