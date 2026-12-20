/**
 * Relevance ranking.
 *
 * Search relevance is the primary objective — popularity is only ever a
 * tie-breaker, never a reason to rank a track higher.
 */

import { coverage, foldTitle, similarity, tokenize } from './normalize.js';
import type { Track } from '../types.js';

export interface Relevance {
  score: number;
  reasons: string[];
}

/** Words that mark a track as a version rather than the original recording. */
const VERSION_WORDS =
  /\b(remix|remaster|live|cover|acoustic|instrumental|karaoke|version|edit|mix|rework|radio edit|extended|demo)\b/i;

export function scoreRelevance(track: Track, query: string): Relevance {
  const normalized = query.toLowerCase().trim();
  const folded = foldTitle(query);
  const tokens = tokenize(query);
  const title = foldTitle(track.title);
  const artist = foldTitle(track.artist);
  const album = foldTitle(track.album ?? '');
  const haystack = [title, artist, album, (track.genre ?? '').toLowerCase(), track.tags.join(' ').toLowerCase()].join(' ');

  let score = 0;
  const reasons: string[] = [];

  if (title === folded) {
    score += 120;
    reasons.push('exact title');
  } else if (title.startsWith(folded)) {
    score += 85;
    reasons.push('title prefix');
  } else if (title.includes(folded)) {
    score += 60;
    reasons.push('title contains');
  } else {
    const sim = similarity(folded, title);
    if (sim >= 0.6) {
      score += sim * 55;
      reasons.push('similar title');
    }
  }

  if (artist === folded) {
    score += 70;
    reasons.push('exact artist');
  } else if (artist.startsWith(folded)) {
    score += 48;
    reasons.push('artist prefix');
  } else if (artist.includes(folded)) {
    score += 32;
    reasons.push('artist contains');
  } else {
    const sim = similarity(folded, artist);
    if (sim >= 0.6) {
      score += sim * 40;
      reasons.push('similar artist');
    }
  }

  // The album only counts when it says something the title does not. Many
  // catalogues name a single after its only track, and that is not a signal.
  if (album && album.includes(folded) && !album.includes(title) && !title.includes(album)) {
    score += 22;
    reasons.push('album match');
  }

  const covered = coverage(tokens, haystack);
  if (covered > 0) {
    score += covered * 35;
    reasons.push('token coverage');
  }

  if (track.genre && normalized && track.genre.toLowerCase().includes(normalized)) {
    score += 18;
    reasons.push('genre match');
  }
  if (track.mood && normalized && track.mood.toLowerCase().includes(normalized)) {
    score += 14;
    reasons.push('mood match');
  }

  // Popularity is a tie-breaker only (max 6 points).
  score += Math.min(6, Math.log10(1 + track.playCount) / 3);

  // The complete recording is more useful than a preview of the same song.
  if (track.fullPlaybackAvailable) {
    score += 4;
    reasons.push('complete recording');
  }

  // A release with artwork, an album, a genre and a date is far more likely to
  // be the real recording than a bare upload of a cover.
  let completeness = 0;
  if (track.album) completeness += 2;
  if (track.artwork) completeness += 2;
  if (track.genre) completeness += 2;
  if (track.releaseDate) completeness += 1;
  if (completeness) {
    score += completeness;
    reasons.push('complete release');
  }

  // A remix or a live take is not the recording the user asked for.
  if (VERSION_WORDS.test(track.title)) {
    score -= 8;
    reasons.push('a version of the song');
  }

  return { score: Number(score.toFixed(3)), reasons };
}

export function isRelevant(track: Track, query: string, threshold = 18): boolean {
  return scoreRelevance(track, query).score >= threshold;
}
