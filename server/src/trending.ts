import { isReasonableLength, searchTracks } from './audius.js';
import { catalogIndex } from './search/index.js';
import type { Track } from './types.js';

export interface TrendingCategory {
  id: string;
  label: string;
  emoji: string;
  queries: string[];
  tags?: string;
}

export const TRENDING_CATEGORIES: TrendingCategory[] = [
  { id: 'bollywood', label: 'Bollywood', emoji: '🎬', queries: ['bollywood', 'bollywood love song', 'bollywood remix'] },
  { id: 'hollywood', label: 'Hollywood', emoji: '🎥', queries: ['hollywood', 'english pop hits', 'hollywood soundtrack'] },
  { id: 'bhojpuri', label: 'Bhojpuri', emoji: '🥁', queries: ['bhojpuri song', 'bhojpuri dj', 'bhojpuri sad'] },
  { id: 'punjabi', label: 'Punjabi', emoji: '🕺', queries: ['punjabi song', 'punjabi remix', 'punjabi love'] },
  { id: 'tamil', label: 'Tamil', emoji: '🎶', queries: ['tamil song', 'tamil remix', 'tamil love song'] },
  { id: 'telugu', label: 'Telugu', emoji: '💃', queries: ['telugu song', 'telugu remix'] },
  { id: 'kpop', label: 'K-pop', emoji: '💫', queries: ['kpop', 'k-pop dance'] },
  { id: 'hindi', label: 'Hindi', emoji: '🇮🇳', queries: ['hindi song', 'hindi lofi', 'hindi sad song'] },
  { id: 'lofi', label: 'Lo-fi', emoji: '🎧', queries: ['lofi', 'lofi beats'] },
  { id: 'hiphop', label: 'Hip-Hop', emoji: '🎤', queries: ['hip hop', 'rap beat'] },
];

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { expires: number; tracks: Track[] }>();

async function buildCategory(category: TrendingCategory): Promise<Track[]> {
  const settled = await Promise.allSettled(
    category.queries.map((query) => searchTracks({ query, limit: 20 })),
  );
  const seen = new Set<string>();
  const tracks: Track[] = [];

  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const track of result.value) {
      if (seen.has(track.id) || !isReasonableLength(track)) continue;
      seen.add(track.id);
      tracks.push(track);
    }
  }

  const ranked = tracks.sort((a, b) => b.playCount - a.playCount);
  catalogIndex.addMany(ranked);
  return ranked;
}

export async function getTrending(categoryId: string, limit = 8): Promise<Track[]> {
  const category = TRENDING_CATEGORIES.find((c) => c.id === categoryId);
  if (!category) return [];

  const cached = cache.get(categoryId);
  let pool = cached && cached.expires > Date.now() ? cached.tracks : null;

  if (!pool) {
    pool = await buildCategory(category);
    cache.set(categoryId, { expires: Date.now() + CACHE_TTL_MS, tracks: pool });
  }

  return pool.slice(0, limit);
}

export async function getTrendingOverview(limit = 6): Promise<Record<string, Track[]>> {
  const entries = await Promise.all(
    TRENDING_CATEGORIES.map(async (category) => {
      try {
        return [category.id, await getTrending(category.id, limit)] as const;
      } catch {
        return [category.id, [] as Track[]] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}
