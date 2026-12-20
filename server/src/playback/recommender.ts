/**
 * Hybrid recommendation ranking for radio mode.
 *
 * The weights below are heuristics, not a tuned model. The point is that the
 * ranking is explainable: every feature is in 0..1 and the weighted sum can be
 * broken down in the UI ("why this song?").
 *
 * Context restrictions always override the score. A great workout track never
 * enters a strictly romantic playlist just because the numbers like it.
 */

import { MOOD_BY_ID, genreFallbackMood, scoreAgainstMood } from '../moods.js';
import type { Track } from '../types.js';

export interface RecommendationFeatures {
  songSimilarity: number;
  userPreference: number;
  moodCompatibility: number;
  collaborativeScore: number;
  discoveryScore: number;
}

export interface RankedRecommendation {
  track: Track;
  score: number;
  features: RecommendationFeatures;
  reasons: string[];
}

export const RECOMMENDATION_WEIGHTS = {
  songSimilarity: 0.3,
  userPreference: 0.3,
  moodCompatibility: 0.2,
  collaborativeScore: 0.15,
  discoveryScore: 0.05,
} as const;

export function scoreRecommendation(f: RecommendationFeatures): number {
  return (
    RECOMMENDATION_WEIGHTS.songSimilarity * f.songSimilarity +
    RECOMMENDATION_WEIGHTS.userPreference * f.userPreference +
    RECOMMENDATION_WEIGHTS.moodCompatibility * f.moodCompatibility +
    RECOMMENDATION_WEIGHTS.collaborativeScore * f.collaborativeScore +
    RECOMMENDATION_WEIGHTS.discoveryScore * f.discoveryScore
  );
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function norm(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const value of a) if (b.has(value)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function tokenSet(value: string): Set<string> {
  return new Set(
    value
      .split(' ')
      .filter((token) => token.length > 2),
  );
}

export interface HistorySignal {
  artists: Map<string, number>;
  genres: Map<string, number>;
  moods: Map<string, number>;
  /** artist A -> artist B -> times they were played close together */
  coOccurrence: Map<string, Map<string, number>>;
  recentArtists: Set<string>;
  total: number;
}

export function buildHistorySignal(artists: string[], genres: string[], moods: string[]): HistorySignal {
  const artistCounts = new Map<string, number>();
  const genreCounts = new Map<string, number>();
  const moodCounts = new Map<string, number>();
  const coOccurrence = new Map<string, Map<string, number>>();

  for (const artist of artists) {
    artistCounts.set(artist, (artistCounts.get(artist) ?? 0) + 1);
  }
  for (const genre of genres) genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
  for (const mood of moods) moodCounts.set(mood, (moodCounts.get(mood) ?? 0) + 1);

  // Co-occurrence: every artist is linked to the artist that played right
  // before it. This is a cheap stand-in for collaborative filtering when there
  // is not enough history for a real matrix.
  for (let i = 1; i < artists.length; i += 1) {
    const previous = artists[i - 1];
    const current = artists[i];
    if (!previous || !current || previous === current) continue;
    const row = coOccurrence.get(previous) ?? new Map<string, number>();
    row.set(current, (row.get(current) ?? 0) + 1);
    coOccurrence.set(previous, row);
  }

  return {
    artists: artistCounts,
    genres: genreCounts,
    moods: moodCounts,
    coOccurrence,
    recentArtists: new Set(artists.slice(0, 10)),
    total: artists.length,
  };
}

export function emptyHistorySignal(): HistorySignal {
  return buildHistorySignal([], [], []);
}

const VERSION_WORDS =
  /\b(remix|remaster|live|cover|acoustic|instrumental|karaoke|version|edit|mix|rework|extended|demo|sped up|slowed)\b/i;

/** How close two tracks are, ignoring popularity. */
export function songSimilarity(track: Track, seed: Track): number {
  let score = 0;

  const seedArtist = norm(seed.artist);
  const trackArtist = norm(track.artist);
  if (seedArtist && seedArtist === trackArtist) score += 0.6;

  const seedGenre = norm(seed.genre);
  const trackGenre = norm(track.genre);
  if (seedGenre && seedGenre === trackGenre) score += 0.25;

  const seedMood = norm(seed.mood);
  const trackMood = norm(track.mood);
  if (seedMood && seedMood === trackMood) score += 0.2;

  const tagOverlap = jaccard(tokenSet(seed.tags.join(' ')), tokenSet(track.tags.join(' ')));
  score += tagOverlap * 0.3;

  const titleOverlap = jaccard(tokenSet(norm(seed.title)), tokenSet(norm(track.title)));
  score += titleOverlap * 0.2;

  if (seed.bpm && track.bpm) {
    const distance = Math.abs(seed.bpm - track.bpm);
    score += Math.max(0, 1 - distance / 60) * 0.15;
  }

  const artistOverlap = jaccard(tokenSet(seedArtist), tokenSet(trackArtist));
  score += artistOverlap * 0.1;

  // A remix or a live take is not the next song of a radio station.
  if (VERSION_WORDS.test(track.title)) score *= 0.55;

  return clamp01(score);
}

/** How well the track matches what the user actually listens to. */
export function userPreference(track: Track, signal: HistorySignal): number {
  if (!signal.total) return 0;

  const artist = norm(track.artist);
  const artistHits = signal.artists.get(artist) ?? 0;
  const genre = norm(track.genre);
  const genreHits = genre ? (signal.genres.get(genre) ?? 0) : 0;
  const mood = norm(track.mood);
  const moodHits = mood ? (signal.moods.get(mood) ?? 0) : 0;

  const artistScore = clamp01(artistHits / Math.max(3, signal.total * 0.25));
  const genreScore = clamp01(genreHits / Math.max(3, signal.total * 0.4));
  const moodScore = clamp01(moodHits / Math.max(3, signal.total * 0.4));

  return clamp01(artistScore * 0.5 + genreScore * 0.3 + moodScore * 0.2);
}

/** How well the track fits the active mood (0 when there is no mood context). */
export function moodCompatibility(track: Track, moodId: string | null): number {
  if (!moodId) return 0;
  const mood = MOOD_BY_ID.get(moodId);
  if (!mood) return 0;
  const { score } = scoreAgainstMood(track, mood);
  if (score > 0) {
    // 12 is roughly a strong multi-signal match, so the feature lands in 0..1.
    return clamp01(score / 12);
  }
  // No mood tag: the genre is the only evidence there is.
  if (genreFallbackMood(track) === moodId) return 0.45;
  return 0;
}

/**
 * Collaborative-ish signal: artists that used to play next to the seed (or
 * the same neighbourhood of the listening history).
 */
export function collaborativeScore(
  track: Track,
  seed: Track,
  signal: HistorySignal,
): number {
  if (!signal.total) return 0;

  const artist = norm(track.artist);
  const seedArtist = norm(seed.artist);
  if (!artist) return 0;

  let score = 0;

  const row = signal.coOccurrence.get(seedArtist);
  const paired = row?.get(artist) ?? 0;
  if (paired) score += clamp01(paired / Math.max(1, signal.total * 0.2));

  // Artists that the user plays often and that share the candidate's genre
  // are a weaker but broader signal.
  const genre = norm(track.genre);
  if (genre && signal.genres.has(genre)) score += 0.35;

  if (artist && signal.artists.has(artist)) score += 0.15;

  return clamp01(score);
}

/** Reward tracks from artists the user has not heard recently. */
export function discoveryScore(track: Track, signal: HistorySignal): number {
  const artist = norm(track.artist);
  if (!artist) return 0;
  if (!signal.total) return 0.5;
  if (signal.recentArtists.has(artist)) return 0;
  if (signal.artists.has(artist)) return 0.45;
  return 1;
}

export interface RankOptions {
  seed: Track;
  signal: HistorySignal;
  moodId: string | null;
  exclude?: Set<string>;
}

/**
 * Rank candidates for a seed song. This is the one place the radio ranking
 * happens, so the first queue and every later queue agree.
 */
export function rankForSeed(
  seed: Track,
  candidates: Track[],
  history: { artists: string[]; genres: string[]; moods: string[] },
  moodId: string | null,
  exclude: Set<string> = new Set(),
  options: { artistCap?: number; limit?: number } = {},
): RankedRecommendation[] {
  const signal = buildHistorySignal(history.artists, history.genres, history.moods);
  const ranked = rankRecommendations(candidates, { seed, signal, moodId, exclude }, options);

  // The complete recording is preferred over a 30 second preview of the same
  // song. This is a small nudge, not a hard rule — a preview can still win
  // when it is the better match.
  return ranked
    .map((entry) => ({
      ...entry,
      score: entry.score + (entry.track.fullPlaybackAvailable ? 0.04 : 0),
    }))
    .sort((a, b) => b.score - a.score);
}

/**
 * Rank candidates. The artist cap keeps one singer from taking over the
 * queue; the cap is applied after scoring so relevance always wins.
 */
export function rankRecommendations(
  candidates: Track[],
  options: RankOptions,
  options2: { artistCap?: number; limit?: number } = {},
): RankedRecommendation[] {
  const { artistCap = 2, limit = 25 } = options2;
  const exclude = options.exclude ?? new Set<string>();

  const scored: RankedRecommendation[] = [];
  for (const track of candidates) {
    if (!track.id) continue;
    if (exclude.has(track.id)) continue;

    const features: RecommendationFeatures = {
      songSimilarity: songSimilarity(track, options.seed),
      userPreference: userPreference(track, options.signal),
      moodCompatibility: moodCompatibility(track, options.moodId),
      collaborativeScore: collaborativeScore(track, options.seed, options.signal),
      discoveryScore: discoveryScore(track, options.signal),
    };

    const reasons: string[] = [];
    if (features.songSimilarity >= 0.4) reasons.push('similar to what you played');
    if (features.userPreference >= 0.4) reasons.push('an artist you replay');
    if (features.moodCompatibility >= 0.4) reasons.push('fits the current mood');
    if (features.collaborativeScore >= 0.4) reasons.push('often plays with this one');
    if (features.discoveryScore >= 0.9) reasons.push('new artist for you');

    scored.push({ track, score: scoreRecommendation(features), features, reasons });
  }

  scored.sort((a, b) => b.score - a.score || a.track.id.localeCompare(b.track.id));

  const picked: RankedRecommendation[] = [];
  const artistCount = new Map<string, number>();
  for (const entry of scored) {
    if (picked.length >= limit) break;
    const key = norm(entry.track.artist) || entry.track.id;
    const used = artistCount.get(key) ?? 0;
    if (used >= artistCap) continue;
    artistCount.set(key, used + 1);
    picked.push(entry);
  }

  // Top up if the artist cap was too strict for a small candidate set.
  if (picked.length < limit) {
    for (const entry of scored) {
      if (picked.length >= limit) break;
      if (picked.some((p) => p.track.id === entry.track.id)) continue;
      picked.push(entry);
    }
  }

  return picked;
}
