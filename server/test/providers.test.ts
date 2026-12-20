import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeDeezerTrack,
} from '../src/providers/deezer.js';
import { normalizeItunesTrack } from '../src/providers/itunes.js';
import { normalizeSpotifyTrack } from '../src/providers/spotify.js';
import { parseScopedId, providerTrackId, scopedId } from '../src/providers/types.js';
import type { CatalogueProvider } from '../src/providers/types.js';
import { searchProviders } from '../src/providers/index.js';
import { makeTrack } from './helpers.js';

describe('provider ids', () => {
  it('namespaces every catalogue but Audius', () => {
    assert.equal(providerTrackId('audius', 'P6oYJ'), 'P6oYJ');
    assert.equal(providerTrackId('itunes', 123), 'itunes:123');
    assert.equal(providerTrackId('spotify', 'abc'), 'spotify:abc');
  });

  it('splits a namespaced id back apart', () => {
    assert.deepEqual(parseScopedId('itunes:1635014240'), {
      provider: 'itunes',
      rawId: '1635014240',
    });
    assert.deepEqual(parseScopedId('P6oYJ'), { provider: 'audius', rawId: 'P6oYJ' });
  });

  it('builds scoped ids', () => {
    assert.equal(scopedId('deezer', 42), 'deezer:42');
  });
});

describe('iTunes provider', () => {
  it('maps a track to the app shape', () => {
    const track = normalizeItunesTrack({
      trackId: 1635014240,
      artistId: 213157068,
      artistName: 'Pritam, Arijit Singh',
      collectionName: 'Kesariya - Single',
      trackName: 'Kesariya (From "Brahmastra")',
      previewUrl: 'https://example.test/preview.m4a',
      artworkUrl100: 'https://example.test/100x100bb.jpg',
      trackTimeMillis: 268165,
      primaryGenreName: 'Bollywood',
      releaseDate: '2022-07-17T12:00:00Z',
      trackViewUrl: 'https://music.apple.com/track/1',
    });

    assert.ok(track);
    assert.equal(track.id, 'itunes:1635014240');
    assert.equal(track.title, 'Kesariya (From "Brahmastra")');
    assert.equal(track.artist, 'Pritam, Arijit Singh');
    assert.equal(track.album, 'Kesariya - Single');
    assert.equal(track.duration, 268);
    assert.equal(track.genre, 'Bollywood');
    assert.equal(track.provider, 'itunes');
    assert.equal(track.isPreview, true);
    assert.equal(track.isStreamable, true);
    assert.equal(track.streamUrl, 'https://example.test/preview.m4a');
    assert.match(track.artwork ?? '', /600x600bb\.jpg$/);
  });

  it('drops a track without a title', () => {
    assert.equal(normalizeItunesTrack({ trackId: 1 } as never), null);
  });
});

describe('Deezer provider', () => {
  it('maps a track to the app shape', () => {
    const track = normalizeDeezerTrack({
      id: 3135556,
      title: 'Harder, Better, Faster, Stronger',
      duration: 226,
      preview: 'https://example.test/deezer.mp3',
      isrc: 'GBDUW0000059',
      artist: { id: 27, name: 'Daft Punk' },
      album: { id: 302, title: 'Discovery', cover_big: 'https://example.test/cover.jpg' },
    });

    assert.ok(track);
    assert.equal(track.id, 'deezer:3135556');
    assert.equal(track.artist, 'Daft Punk');
    assert.equal(track.album, 'Discovery');
    assert.equal(track.isrc, 'GBDUW0000059');
    assert.equal(track.provider, 'deezer');
    assert.equal(track.isPreview, true);
  });
});

describe('Spotify provider', () => {
  it('maps a track and its audio features', () => {
    const track = normalizeSpotifyTrack(
      {
        id: 'abc123',
        name: 'Kesariya',
        popularity: 78,
        duration_ms: 268165,
        preview_url: 'https://example.test/spotify.mp3',
        external_urls: { spotify: 'https://open.spotify.com/track/abc123' },
        artists: [{ id: 'a1', name: 'Arijit Singh' }],
        album: {
          id: 'al1',
          name: 'Brahmastra',
          release_date: '2022-07-17',
          images: [{ url: 'https://example.test/cover.jpg' }],
        },
      },
      { tempo: 92.4, key: 9 },
    );

    assert.ok(track);
    assert.equal(track.id, 'spotify:abc123');
    assert.equal(track.bpm, 92);
    assert.equal(track.musicalKey, 'A major');
    assert.equal(track.playCount, 78);
    assert.equal(track.provider, 'spotify');
    assert.equal(track.isPreview, true);
  });

  it('works without audio features', () => {
    const track = normalizeSpotifyTrack({ id: 'x', name: 'Song' });
    assert.equal(track?.bpm, null);
    assert.equal(track?.musicalKey, null);
  });
});

describe('the provider fan-out', () => {
  const failing: CatalogueProvider = {
    id: 'broken',
    label: 'Broken',
    audio: 'preview',
    enabled: () => true,
    search: async () => {
      throw new Error('provider is down');
    },
  };

  const working: CatalogueProvider = {
    id: 'working',
    label: 'Working',
    audio: 'full',
    enabled: () => true,
    search: async () => ({
      tracks: [makeTrack({ id: 'w1', title: 'A Song', provider: 'working' })],
    }),
  };

  it('keeps the results of the providers that work', async () => {
    const result = await searchProviders('song', { providers: [failing, working] });

    assert.equal(result.tracks.length, 1);
    assert.equal(result.tracks[0].id, 'w1');

    const failed = result.reports.find((report) => report.id === 'broken');
    const ok = result.reports.find((report) => report.id === 'working');
    assert.equal(failed?.ok, false);
    assert.match(failed?.error ?? '', /provider is down/);
    assert.equal(ok?.ok, true);
    assert.equal(ok?.count, 1);
  });

  it('reports what every catalogue answered', async () => {
    const result = await searchProviders('song', { providers: [failing, working] });
    assert.equal(result.reports.length, 2);
    assert.ok(result.reports.every((report) => typeof report.durationMs === 'number'));
  });

  it('passes each catalogue its own cursor and reports the next one', async () => {
    const paged: CatalogueProvider = {
      id: 'paged',
      label: 'Paged',
      audio: 'full',
      enabled: () => true,
      search: async (_query, options) => {
        const offset = Number(options?.cursor ?? 0);
        return {
          tracks: [makeTrack({ id: `p${offset}`, title: `Page ${offset}` })],
          nextCursor: String(offset + 1),
        };
      },
    };

    const first = await searchProviders('song', { providers: [paged] });
    assert.equal(first.tracks[0].id, 'p0');
    assert.equal(first.cursors.paged, '1');
    assert.equal(first.hasMore, true);

    const second = await searchProviders('song', {
      providers: [paged],
      cursors: first.cursors,
    });
    assert.equal(second.tracks[0].id, 'p1');
    assert.equal(second.cursors.paged, '2');
  });
});
