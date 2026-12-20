import { isReasonableLength, searchTracks, trendingTracks } from './audius.js';
import { MOOD_BY_ID, scoreAgainstMood } from './moods.js';
import { searchProviders, type MultiProviderResult } from './providers/index.js';
import { catalogIndex } from './search/index.js';
import type { Track } from './types.js';

const POOL_TTL_MS = 10 * 60 * 1000;
const POOL_SIZE = 120;

interface PoolEntry {
  expires: number;
  tracks: Track[];
}

const pools = new Map<string, PoolEntry>();
const inflight = new Map<string, Promise<Track[]>>();

async function buildPool(moodId: string): Promise<Track[]> {
  const mood = MOOD_BY_ID.get(moodId);
  if (!mood) return [];

  const keyword = mood.keywords[0] ?? mood.label;

  // Every catalogue is asked at once — that is what makes the pool cover the
  // whole planet instead of one provider's corner of it.
  const fanOut = mood.queries.slice(0, 2).map((query) =>
    searchProviders(query, { limit: 25, country: moodStorefront(moodId) }),
  );

  const requests: Promise<Track[] | MultiProviderResult>[] = [
    ...fanOut,
    ...mood.genres.slice(0, 2).map((genre) => searchTracks({ query: keyword, genre, limit: 20 })),
    trendingTracks(60),
  ];

  const settled = await Promise.allSettled(requests);
  const seen = new Set<string>();
  const collected: Track[] = [];

  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    const tracks = Array.isArray(result.value)
      ? result.value
      : (result.value as { tracks?: Track[] }).tracks ?? [];
    for (const track of tracks) {
      if (seen.has(track.id)) continue;
      if (!isReasonableLength(track)) continue;
      seen.add(track.id);
      collected.push(track);
    }
  }

  const ranked = collected
    .map((track) => ({ track, score: scoreAgainstMood(track, mood).score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, POOL_SIZE)
    .map((entry) => entry.track);

  // Everything in a mood pool also feeds the search index and the radio
  // engine's candidate pool.
  catalogIndex.addMany(ranked);
  return ranked;
}

/**
 * Some moods live in one corner of the world. Asking the right storefront
 * finds the local catalogue instead of the American one.
 */
function moodStorefront(moodId: string): string {
  switch (moodId) {
    case 'romantic':
    case 'emotional':
      return 'IN';
    case 'party':
      return 'BR';
    case 'dreamy':
      return 'JP';
    default:
      return 'US';
  }
}

export async function getMoodPool(moodId: string): Promise<Track[]> {
  const cached = pools.get(moodId);
  if (cached && cached.expires > Date.now()) return cached.tracks;

  const pending = inflight.get(moodId);
  if (pending) return pending;

  const promise = buildPool(moodId)
    .then((tracks) => {
      pools.set(moodId, { expires: Date.now() + POOL_TTL_MS, tracks });
      return tracks;
    })
    .finally(() => inflight.delete(moodId));

  inflight.set(moodId, promise);
  return promise;
}

function pickDistinct(tracks: Track[], count: number, exclude: Set<string>): Track[] {
  const picked: Track[] = [];
  const artistCount = new Map<string, number>();

  const take = (pool: Track[]) => {
    for (const track of pool) {
      if (picked.length >= count) break;
      if (exclude.has(track.id) || picked.some((p) => p.id === track.id)) continue;
      const artistKey = track.artistId || track.artist.toLowerCase();
      const used = artistCount.get(artistKey) ?? 0;
      if (used >= 1) continue;
      artistCount.set(artistKey, used + 1);
      picked.push(track);
    }
  };

  // The complete recording always comes first — a preview is a fallback, not
  // the main course.
  take(tracks.filter((track) => track.fullPlaybackAvailable));
  take(tracks.filter((track) => !track.fullPlaybackAvailable));

  if (picked.length < count) {
    for (const track of tracks) {
      if (picked.length >= count) break;
      if (exclude.has(track.id) || picked.some((p) => p.id === track.id)) continue;
      picked.push(track);
    }
  }

  return picked;
}

export async function getMoodQueue(
  moodId: string,
  count: number,
  excludeIds: string[] = [],
): Promise<Track[]> {
  const pool = await getMoodPool(moodId);
  return pickDistinct(pool, count, new Set(excludeIds));
}

export async function getMoodSuggestions(
  moodId: string,
  limit: number,
  excludeIds: string[] = [],
): Promise<Track[]> {
  const pool = await getMoodPool(moodId);
  const exclude = new Set(excludeIds);
  return pool.filter((track) => !exclude.has(track.id)).slice(0, limit);
}

export async function warmMoodPools(moodIds: string[]): Promise<void> {
  for (const moodId of moodIds) {
    try {
      await getMoodPool(moodId);
    } catch {
      /* a mood that cannot be prefetched is simply built on demand */
    }
  }
}
