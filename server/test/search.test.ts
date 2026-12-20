import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CatalogIndex } from '../src/search/index.js';
import { mergeResults, rankTracks, searchCatalog } from '../src/search/pipeline.js';
import { scoreRelevance } from '../src/search/ranking.js';
import { similarity } from '../src/search/normalize.js';
import type { Track } from '../src/types.js';
import { makeTrack } from './helpers.js';

const catalogue: Track[] = [
  makeTrack({
    id: 't1',
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
    album: 'Aashiqui 2',
    genre: 'Bollywood',
    tags: ['romantic', 'love'],
  }),
  makeTrack({
    id: 't2',
    title: 'Heeriye',
    artist: 'Shrijit',
    album: 'Jawan',
    genre: 'Bollywood',
    tags: ['romantic'],
  }),
  makeTrack({
    id: 't3',
    title: 'Kesariya',
    artist: 'Arijit Singh',
    album: 'Brahmastra',
    genre: 'Bollywood',
    tags: ['romantic', 'love'],
  }),
  makeTrack({
    id: 't4',
    title: 'Channa Mereya',
    artist: 'Arijit Singh feat. Pritam',
    album: 'Ae Dil Hai Mushkil',
    genre: 'Bollywood',
  }),
  makeTrack({
    id: 't5',
    title: 'Blue Bird',
    artist: 'Nirvana',
    album: 'Nirvana',
    genre: 'Rock',
    releaseDate: '2025-06-01',
  }),
];

function localIndex(tracks: Track[] = catalogue): CatalogIndex {
  const index = new CatalogIndex();
  index.addMany(tracks);
  return index;
}

const neverCalled = async () => {
  throw new Error('the provider should not have been called');
};

describe('search — local retrieval', () => {
  it('finds an exact title', async () => {
    const outcome = await searchCatalog('Tum Hi Ho', {
      index: localIndex(),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.equal(outcome.tracks[0]?.id, 't1');
  });

  it('finds a partial title', async () => {
    const outcome = await searchCatalog('kesari', {
      index: localIndex(),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.equal(outcome.tracks[0]?.id, 't3');
  });

  it('finds a track by artist', async () => {
    const outcome = await searchCatalog('Arijit Singh', {
      index: localIndex(),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.ok(outcome.tracks.some((track) => track.artist === 'Arijit Singh'));
  });

  it('tolerates a common misspelling', async () => {
    const outcome = await searchCatalog('Tum Hee Ho', {
      index: localIndex(),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.equal(outcome.tracks[0]?.id, 't1');
  });

  it('tolerates punctuation and case differences', async () => {
    const outcome = await searchCatalog('  tUM-hi ho!  ', {
      index: localIndex(),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.equal(outcome.tracks[0]?.id, 't1');
  });

  it('finds a featured artist', async () => {
    const outcome = await searchCatalog('Pritam', {
      index: localIndex(),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.ok(outcome.tracks.some((track) => track.id === 't4'));
  });

  it('finds a newly released track', async () => {
    const outcome = await searchCatalog('Blue Bird', {
      index: localIndex(),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.equal(outcome.tracks[0]?.id, 't5');
  });

  it('keeps a valid track that has no artwork', async () => {
    const withoutArt = makeTrack({ id: 'noart', title: 'No Artwork Song', artwork: null });
    const outcome = await searchCatalog('No Artwork', {
      index: localIndex([withoutArt]),
      providers: { primary: neverCalled, fallback: neverCalled },
      silent: true,
    });

    assert.equal(outcome.tracks.length, 1);
    assert.equal(outcome.tracks[0].artwork, null);
  });
});

describe('search — relevance ranking', () => {
  it('ranks the exact title above a partial match', () => {
    const ranked = rankTracks(catalogue, 'Tum Hi Ho');
    assert.equal(ranked[0].id, 't1');
  });

  it('does not rank a track highly only because it is popular', () => {
    const popular = makeTrack({
      id: 'pop',
      title: 'Totally Different Song',
      artist: 'Someone',
      playCount: 9_000_000,
    });
    const exact = makeTrack({
      id: 'exact',
      title: 'Nothing Alike',
      artist: 'Someone Else',
      playCount: 10,
    });

    const ranked = rankTracks([popular, exact], 'Nothing Alike');
    assert.equal(ranked[0].id, 'exact');
  });

  it('scores an exact title above a fuzzy title', () => {
    const exact = scoreRelevance(catalogue[0], 'Tum Hi Ho').score;
    const fuzzy = scoreRelevance(catalogue[1], 'Tum Hi Ho').score;
    assert.ok(exact > fuzzy);
  });

  it('ranks a title match above a token-only match', () => {
    const titleMatch = scoreRelevance(catalogue[0], 'Tum Hi Ho').score;
    const albumMatch = scoreRelevance(catalogue[3], 'Tum Hi Ho').score;
    assert.ok(titleMatch > albumMatch);
  });
});

describe('search — merging and deduplication', () => {
  it('removes the same track that arrives from two sources', () => {
    const { tracks, duplicatesRemoved } = mergeResults([catalogue[0]], [catalogue[0]]);
    assert.equal(tracks.length, 1);
    assert.equal(duplicatesRemoved, 1);
  });

  it('removes a duplicate recording with a different provider id', () => {
    const copy = makeTrack({
      id: 'copy',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      duration: 200,
    });
    const { tracks, duplicatesRemoved } = mergeResults([catalogue[0]], [copy]);
    assert.equal(tracks.length, 1);
    assert.equal(duplicatesRemoved, 1);
  });

  it('keeps a distinct version of the same song', () => {
    const live = makeTrack({
      id: 'live',
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      duration: 320,
    });
    const { tracks } = mergeResults([catalogue[0]], [live]);
    assert.equal(tracks.length, 2);
  });

  it('drops tracks without the required metadata', () => {
    const broken = { ...catalogue[0], id: '', title: '' } as Track;
    const { tracks, removedDuringValidation } = mergeResults([broken, catalogue[0]]);
    assert.equal(tracks.length, 1);
    assert.equal(removedDuringValidation, 1);
  });
});

describe('search — providers and fallback', () => {
  it('uses the provider when the local catalogue has nothing', async () => {
    const outcome = await searchCatalog('Chitta Ve', {
      index: localIndex([]),
      providers: {
        primary: async () => [
          makeTrack({ id: 'p1', title: 'Chitta Ve', artist: 'Arijit Singh' }),
        ],
        fallback: neverCalled,
      },
      silent: true,
    });

    assert.equal(outcome.tracks[0]?.id, 'p1');
    assert.equal(outcome.diagnostics.providerCount, 1);
  });

  it('falls back to the second provider when the primary returns too little', async () => {
    const outcome = await searchCatalog('Chitta Ve', {
      index: localIndex([]),
      providers: {
        primary: async () => [],
        fallback: async () => [
          makeTrack({ id: 'f1', title: 'Chitta Ve', artist: 'Arijit Singh' }),
        ],
      },
      silent: true,
    });

    assert.equal(outcome.tracks[0]?.id, 'f1');
    assert.equal(outcome.diagnostics.fallbackUsed, true);
  });

  it('keeps the primary results when the fallback provider fails', async () => {
    const outcome = await searchCatalog('Chitta Ve', {
      index: localIndex([]),
      providers: {
        primary: async () => [
          makeTrack({ id: 'p1', title: 'Chitta Ve', artist: 'Arijit Singh' }),
        ],
        fallback: async () => {
          throw new Error('provider timeout');
        },
      },
      silent: true,
    });

    assert.equal(outcome.tracks.length, 1);
    assert.equal(outcome.tracks[0].id, 'p1');
  });

  it('keeps the local results when the primary provider times out', async () => {
    const outcome = await searchCatalog('Tum Hi Ho', {
      index: localIndex(),
      providers: {
        primary: async () => {
          throw new Error('provider timeout');
        },
        fallback: neverCalled,
      },
      silent: true,
    });

    assert.ok(outcome.tracks.length > 0);
    assert.equal(outcome.tracks[0].id, 't1');
    assert.match(outcome.diagnostics.error ?? '', /provider timeout/);
  });

  it('returns an empty result instead of throwing when everything fails', async () => {
    const outcome = await searchCatalog('nothing here', {
      index: localIndex([]),
      providers: {
        primary: async () => {
          throw new Error('rate limited');
        },
        fallback: async () => {
          throw new Error('rate limited');
        },
      },
      silent: true,
    });

    assert.equal(outcome.tracks.length, 0);
    assert.equal(outcome.diagnostics.resultCount, 0);
  });
});

describe('search — pagination', () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    makeTrack({ id: `p${i}`, title: `Paginated Song ${i}`, artist: 'Paginator' }),
  );

  it('does not truncate results across pages', async () => {
    const index = localIndex([]);
    const first = await searchCatalog('Paginated Song', {
      index,
      providers: { primary: async () => many, fallback: neverCalled },
      limit: 5,
      silent: true,
    });
    const second = await searchCatalog('Paginated Song', {
      index,
      providers: { primary: async () => many, fallback: neverCalled },
      limit: 5,
      cursor: first.nextCursor,
      silent: true,
    });

    assert.equal(first.tracks.length, 5);
    assert.equal(second.tracks.length, 5);
    assert.equal(first.diagnostics.hasMore, true);
    assert.ok(first.nextCursor);

    const ids = new Set([...first.tracks, ...second.tracks].map((track) => track.id));
    assert.equal(ids.size, 10);
  });

  it('reports when the last page is reached', async () => {
    const index = localIndex([]);
    let cursor: string | undefined;
    const seen = new Set<string>();
    let last = await searchCatalog('Paginated Song', {
      index,
      providers: { primary: async () => many, fallback: neverCalled },
      limit: 5,
      silent: true,
    });

    for (const track of last.tracks) seen.add(track.id);
    cursor = last.nextCursor;
    while (cursor) {
      last = await searchCatalog('Paginated Song', {
        index,
        providers: { primary: async () => many, fallback: neverCalled },
        limit: 5,
        cursor,
        silent: true,
      });
      for (const track of last.tracks) seen.add(track.id);
      cursor = last.nextCursor;
    }

    assert.equal(seen.size, 12);
    assert.equal(last.diagnostics.hasMore, false);
  });

  it('ignores a cursor that belongs to a different query', async () => {
    const index = localIndex([]);
    const first = await searchCatalog('Paginated Song', {
      index,
      providers: { primary: async () => many, fallback: neverCalled },
      limit: 5,
      silent: true,
    });
    const other = await searchCatalog('Something Else', {
      index,
      providers: { primary: async () => [], fallback: neverCalled },
      cursor: first.nextCursor,
      silent: true,
    });

    assert.equal(other.diagnostics.paginated, false);
  });
});

describe('search — diagnostics', () => {
  it('emits a structured diagnostic event', async () => {
    const outcome = await searchCatalog('Tum Hi Ho', {
      index: localIndex(),
      providers: { primary: async () => [], fallback: neverCalled },
      silent: true,
    });

    assert.equal(outcome.diagnostics.event, 'music_search_completed');
    assert.equal(outcome.diagnostics.query, 'tum hi ho');
    assert.equal(outcome.diagnostics.offset, 0);
    assert.equal(outcome.diagnostics.paginated, false);
    assert.ok(outcome.diagnostics.durationMs >= 0);
  });
});

describe('search — fuzzy matching helpers', () => {
  it('scores identical strings as a perfect match', () => {
    assert.equal(similarity('tum hi ho', 'tum hi ho'), 1);
  });

  it('scores a typo close to the original', () => {
    assert.ok(similarity('kesariya', 'kesriya') > 0.6);
  });
});
