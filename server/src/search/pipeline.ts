/**
 * The search pipeline.
 *
 *   normalise -> local index -> every catalogue -> merge + dedupe
 *             -> rank -> paginate -> diagnostics
 *
 * Search relevance is the primary objective. Popularity is only ever a
 * tie-breaker, and a provider failure never erases the results we already
 * have.
 */

import { PROVIDERS, searchProviders, type ProviderSearchReport } from '../providers/index.js';
import type { Track } from '../types.js';
import { catalogIndex, type CatalogIndex } from './index.js';
import { recordSearch, type SearchDiagnostics } from './diagnostics.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { foldTitle, normalizeQuery, tokenize } from './normalize.js';
import { scoreRelevance } from './ranking.js';

export interface SearchOptions {
  limit?: number;
  /** Continue from the cursor a previous page returned. */
  cursor?: string;
  /** Minimum relevance score a local match needs before it counts as "good". */
  relevanceThreshold?: number;
  /** Injected providers — used by the tests and by alternative catalogues. */
  providers?: {
    primary?: (params: { query: string; limit: number; offset?: number }) => Promise<Track[]>;
    fallback?: (params: { query: string; limit: number; offset?: number }) => Promise<Track[]>;
  };
  /** The local catalogue index to consult. */
  index?: CatalogIndex;
  /** Skip the structured log line (used by the tests). */
  silent?: boolean;
  /** Only ask these catalogues. */
  providerIds?: string[];
  /** Storefront / country code for catalogues that support one. */
  country?: string;
}

export interface SearchOutcome {
  tracks: Track[];
  suggestions: string[];
  diagnostics: SearchDiagnostics;
  /** The cursor for the next page, when there is one. */
  nextCursor?: string;
}

/** A track is usable metadata when it has an id and a title. */
function hasRequiredMetadata(track: Track): boolean {
  return Boolean(track.id && track.title);
}

function dedupeKey(track: Track): string {
  // The ISRC identifies the recording itself, so the same song in two
  // catalogues collapses into one entry.
  if (track.isrc) return `isrc:${track.isrc.toUpperCase()}`;
  // Ten second buckets: the same recording differs by a second or two between
  // catalogues, while a different version is far enough apart to stay apart.
  return `${foldTitle(track.title)}::${foldTitle(track.artist)}::${Math.round(track.duration / 10)}`;
}

/**
 * Merge a duplicate recording into the one that is already kept.
 *
 * The same song often exists in two catalogues. The richer metadata wins
 * (artwork, genre, BPM) and a full track always beats a 30 second preview.
 */
function enrich(existing: Track, incoming: Track): Track {
  const merged: Track = { ...existing };

  if (!merged.artwork && incoming.artwork) merged.artwork = incoming.artwork;
  if (!merged.artworkMirrors.length && incoming.artworkMirrors.length) {
    merged.artworkMirrors = incoming.artworkMirrors;
  }
  if (!merged.album && incoming.album) merged.album = incoming.album;
  if (!merged.genre && incoming.genre) merged.genre = incoming.genre;
  if (!merged.bpm && incoming.bpm) merged.bpm = incoming.bpm;
  if (!merged.musicalKey && incoming.musicalKey) merged.musicalKey = incoming.musicalKey;
  if (!merged.releaseDate && incoming.releaseDate) merged.releaseDate = incoming.releaseDate;
  if (!merged.isrc && incoming.isrc) merged.isrc = incoming.isrc;
  if (!merged.externalUrl && incoming.externalUrl) merged.externalUrl = incoming.externalUrl;
  if (!merged.license && incoming.license) merged.license = incoming.license;
  if (merged.mood === null && incoming.mood) merged.mood = incoming.mood;

  const mergedTags = new Set([...merged.tags, ...incoming.tags]);
  merged.tags = Array.from(mergedTags);

  // A complete stream beats a preview.
  if (merged.isPreview && !incoming.isPreview && incoming.streamUrl) {
    merged.streamUrl = incoming.streamUrl;
    merged.previewUrl = incoming.previewUrl;
    merged.fullPlaybackAvailable = incoming.fullPlaybackAvailable;
    merged.isStreamable = incoming.isStreamable;
    merged.isPreview = false;
  }

  merged.playCount = Math.max(merged.playCount, incoming.playCount);
  merged.favoriteCount = Math.max(merged.favoriteCount, incoming.favoriteCount);

  return merged;
}

/**
 * Merge result sets, removing exact duplicates and duplicate copies of the
 * same recording. Distinct versions (different duration or a different id)
 * are kept, and duplicates are enriched instead of thrown away.
 */
export function mergeResults(...groups: Track[][]): {
  tracks: Track[];
  duplicatesRemoved: number;
  removedDuringValidation: number;
} {
  const byId = new Map<string, Track>();
  const byRecording = new Map<string, string>();
  let duplicatesRemoved = 0;
  let removedDuringValidation = 0;

  for (const group of groups) {
    for (const track of group) {
      if (!hasRequiredMetadata(track)) {
        removedDuringValidation += 1;
        continue;
      }
      const existing = byId.get(track.id);
      if (existing) {
        byId.set(track.id, enrich(existing, track));
        duplicatesRemoved += 1;
        continue;
      }
      const key = dedupeKey(track);
      const existingId = byRecording.get(key);
      if (existingId) {
        const kept = byId.get(existingId);
        if (kept) byId.set(existingId, enrich(kept, track));
        duplicatesRemoved += 1;
        continue;
      }
      byRecording.set(key, track.id);
      byId.set(track.id, track);
    }
  }

  return { tracks: Array.from(byId.values()), duplicatesRemoved, removedDuringValidation };
}

/**
 * How many catalogues know this recording, and how often the artist shows up
 * for this title. The original recording is normally the one several
 * catalogues agree on — a cover usually exists in only one.
 */
export function consensusScores(tracks: Track[]): Map<string, number> {
  const providers = new Map<string, Set<string>>();
  const variants = new Map<string, number>();
  const titles = new Map<string, Set<string>>();

  const key = (track: Track) => `${foldTitle(track.title)}::${foldTitle(track.artist)}`;

  for (const track of tracks) {
    const id = key(track);
    const provider = track.provider ?? 'unknown';
    const set = providers.get(id) ?? new Set<string>();
    set.add(provider);
    providers.set(id, set);
    variants.set(id, (variants.get(id) ?? 0) + 1);

    const title = foldTitle(track.title);
    const artist = foldTitle(track.artist);
    const artists = titles.get(title) ?? new Set<string>();
    artists.add(artist);
    titles.set(title, artists);
  }

  const scores = new Map<string, number>();
  for (const track of tracks) {
    const id = key(track);
    const providerCount = providers.get(id)?.size ?? 1;
    const variantCount = variants.get(id) ?? 1;
    const artistCount = titles.get(foldTitle(track.title))?.size ?? 1;

    let score = 0;
    // Several catalogues carry the same recording.
    score += Math.min(6, (providerCount - 1) * 3);
    // The same recording shows up more than once (different releases).
    score += Math.min(3, (variantCount - 1) * 1.5);
    // Many artists share this title — the artist that the catalogues repeat
    // is the one the user means.
    score += Math.min(3, (artistCount - 1) * 0.5);

    scores.set(track.id, score);
  }
  return scores;
}

/**
 * Rank by relevance. Popularity is already folded in as a small tie-breaker.
 *
 * When two tracks are equally relevant the full track wins — a complete song
 * is more useful than a 30 second preview of the same song.
 */
export function rankTracks(tracks: Track[], query: string): Track[] {
  const consensus = consensusScores(tracks);
  return tracks
    .map((track) => ({
      track,
      // Catalogue agreement is part of the score, not a separate tie-break:
      // a recording several catalogues carry is very likely the original.
      score: scoreRelevance(track, query).score + (consensus.get(track.id) ?? 0),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(a.track.isPreview ?? false) - Number(b.track.isPreview ?? false) ||
        b.track.playCount - a.track.playCount ||
        a.track.id.localeCompare(b.track.id),
    )
    .map((entry) => entry.track);
}

/**
 * "Did you mean" suggestions: local titles and artists that are close to the
 * query, so a half remembered name still finds the song.
 */
export function buildSuggestions(
  query: string,
  limit = 8,
  index: CatalogIndex = catalogIndex,
): string[] {
  const normalized = normalizeQuery(query);
  if (!normalized) return [];

  const tokens = tokenize(query);
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (value: string) => {
    const key = value.toLowerCase();
    if (!value || seen.has(key)) return;
    seen.add(key);
    out.push(value);
  };

  for (const track of index.all()) {
    const title = foldTitle(track.title);
    const artist = foldTitle(track.artist);
    if (!title) continue;

    const titleMatch =
      title === normalized ||
      title.startsWith(normalized) ||
      title.includes(normalized) ||
      artist.includes(normalized) ||
      artist.startsWith(normalized) ||
      tokens.some((token) => token.length > 2 && title.includes(token));

    if (titleMatch) {
      push(track.title);
      if (track.artist) push(track.artist);
    }
    if (out.length >= limit * 3) break;
  }

  return out.slice(0, limit);
}

/**
 * Run the full search pipeline.
 *
 * The local catalogue index is consulted first (it is free and instant), then
 * every enabled catalogue is asked at once. When a provider returns too little
 * that is actually relevant, the authorised fallback provider is queried and
 * the results are merged.
 *
 * Pagination is cursor based. The cursor carries the query, the ids already
 * returned and each catalogue's own next cursor, so page two continues where
 * page one stopped instead of repeating it.
 */
export async function searchCatalog(query: string, options: SearchOptions = {}): Promise<SearchOutcome> {
  const started = Date.now();
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 50);
  const threshold = options.relevanceThreshold ?? 18;

  const normalized = normalizeQuery(query);
  if (!normalized) {
    const diagnostics: SearchDiagnostics = {
      event: 'music_search_completed',
      query: '',
      provider: 'none',
      resultCount: 0,
      localCount: 0,
      providerCount: 0,
      fallbackUsed: false,
      duplicatesRemoved: 0,
      removedDuringValidation: 0,
      durationMs: Date.now() - started,
      offset: 0,
      limit,
      hasMore: false,
      paginated: false,
    };
    return { tracks: [], suggestions: [], diagnostics };
  }

  const index = options.index ?? catalogIndex;
  const primaryProvider = options.providers?.primary;
  const fallbackProvider = options.providers?.fallback;

  // A cursor only ever continues the query it was issued for.
  const decoded = decodeCursor(options.cursor);
  const cursor = decoded && decoded.q === normalized ? decoded : null;
  const seen = new Set(cursor?.seen ?? []);
  const offset = cursor?.seen.length ?? 0;

  const localMatches = index.match(query, 40).filter((track) => !seen.has(track.id));
  const localRelevant = localMatches.filter(
    (track) => scoreRelevance(track, query).score >= threshold,
  );

  let providerTracks: Track[] = [];
  let providerError: string | undefined;
  let fallbackUsed = false;
  let providerReports: ProviderSearchReport[] = [];
  let providerCursors: Record<string, string> = {};
  let providerHasMore = false;

  if (primaryProvider || fallbackProvider) {
    // Injected providers (tests, alternative catalogues).
    try {
      providerTracks = primaryProvider
        ? await primaryProvider({ query: normalized, limit: 40 })
        : [];
    } catch (err) {
      providerError = (err as Error).message;
    }

    const providerRelevant = providerTracks.filter(
      (track) => scoreRelevance(track, query).score >= threshold,
    );

    let fallbackTracks: Track[] = [];
    if (providerRelevant.length < limit && !providerError && fallbackProvider) {
      try {
        fallbackTracks = await fallbackProvider({ query: normalized, limit: 30 });
        fallbackUsed = fallbackTracks.length > 0;
      } catch {
        fallbackUsed = false;
      }
    }
    providerTracks = mergeResults(providerTracks, fallbackTracks).tracks;
  } else {
    // Every catalogue at once. A provider that fails only loses its own
    // results — the others still answer.
    const wanted = options.providerIds;
    const result = await searchProviders(normalized, {
      limit: 40,
      country: options.country,
      cursors: cursor?.providers,
      ...(wanted
        ? { providers: PROVIDERS.filter((provider) => wanted.includes(provider.id)) }
        : {}),
    });
    providerTracks = result.tracks;
    providerReports = result.reports;
    providerCursors = result.cursors;
    providerHasMore = result.hasMore;
    const failed = providerReports.filter((report) => !report.ok);
    if (failed.length) {
      // A provider that failed is reported, but its results are simply
      // missing — the other catalogues still answer.
      providerError = failed
        .map((report) => `${report.id}: ${report.error ?? 'failed'}`)
        .join('; ');
    }
    fallbackUsed = providerReports.filter((report) => report.ok && report.count > 0).length > 1;
  }

  // A track that was already on an earlier page is never returned again.
  const freshProviderTracks = providerTracks.filter((track) => !seen.has(track.id));
  const merged = mergeResults(localRelevant, freshProviderTracks);
  const ranked = rankTracks(merged.tracks, query).filter((track) => !seen.has(track.id));

  // Everything the app learned from this search goes into the local index so
  // the next search is faster and typo tolerant.
  index.addMany(ranked);

  const tracks = ranked.slice(0, limit);
  const hasMore = ranked.length > tracks.length || providerHasMore;

  const nextSeen = [...(cursor?.seen ?? []), ...tracks.map((track) => track.id)];
  const nextCursor = hasMore
    ? encodeCursor({ v: 1, q: normalized, seen: nextSeen, providers: providerCursors })
    : undefined;

  const removedDuringValidation = merged.removedDuringValidation;

  const diagnostics: SearchDiagnostics = {
    event: 'music_search_completed',
    query: normalized,
    provider: providerReports.length
      ? providerReports
          .filter((report) => report.ok && report.count > 0)
          .map((report) => report.id)
          .join('+') || 'none'
      : fallbackUsed
        ? 'primary+fallback'
        : 'primary',
    resultCount: tracks.length,
    localCount: localRelevant.length,
    providerCount: providerTracks.length,
    fallbackUsed,
    duplicatesRemoved: merged.duplicatesRemoved,
    removedDuringValidation,
    durationMs: Date.now() - started,
    offset,
    limit,
    hasMore,
    paginated: Boolean(cursor),
    ...(providerError ? { error: providerError } : {}),
  };

  if (!options.silent) recordSearch(diagnostics);
  return {
    tracks,
    suggestions: buildSuggestions(query, 8, index),
    diagnostics,
    ...(nextCursor ? { nextCursor } : {}),
  };
}
