/**
 * Full playback resolution.
 *
 * The big catalogues publish metadata and a 30 second preview. That is not the
 * same thing as the complete recording.
 *
 * When a track only has a preview, this looks for the same recording in the
 * catalogues that serve complete tracks. The preview is never stretched,
 * looped or faked — the user either gets the real full track or the track
 * stays clearly labelled as a preview.
 */

import { searchProviders } from '../providers/index.js';
import { foldTitle, similarity } from '../search/normalize.js';
import type { Track } from '../types.js';

/** The catalogues that serve complete recordings. */
const FULL_PLAYBACK_PROVIDERS = ['audius'];

/** How close two recordings have to be to count as the same song. */
const TITLE_THRESHOLD = 0.82;
const ARTIST_THRESHOLD = 0.45;

function artistMatches(candidate: Track, track: Track): number {
  const left = track.artists.length ? track.artists : [track.artist];
  const right = candidate.artists.length ? candidate.artists : [candidate.artist];

  let best = 0;
  for (const a of left) {
    for (const b of right) {
      const score = similarity(foldTitle(a), foldTitle(b));
      if (score > best) best = score;
    }
  }
  return best;
}

/**
 * Find the complete recording of a track, when the catalogue has one.
 * Returns null when there is no authorised full-length version.
 */
export async function findFullVersion(track: Track): Promise<Track | null> {
  if (track.fullPlaybackAvailable) return track;

  const queries = [
    `${track.title} ${track.artist}`,
    track.title,
  ];

  const seen = new Set<string>();
  const candidates: Track[] = [];

  for (const query of queries) {
    try {
      const result = await searchProviders(query, {
        limit: 20,
        providerIds: FULL_PLAYBACK_PROVIDERS,
      });
      for (const candidate of result.tracks) {
        if (seen.has(candidate.id)) continue;
        seen.add(candidate.id);
        if (!candidate.fullPlaybackAvailable) continue;
        candidates.push(candidate);
      }
    } catch {
      /* the catalogue is unreachable — the track simply stays a preview */
    }
  }

  const title = foldTitle(track.title);
  let best: { track: Track; score: number } | null = null;

  for (const candidate of candidates) {
    const candidateTitle = foldTitle(candidate.title);
    const titleScore =
      candidateTitle === title ? 1 : similarity(title, candidateTitle);
    if (titleScore < TITLE_THRESHOLD) continue;

    const artistScore = artistMatches(candidate, track);
    if (artistScore < ARTIST_THRESHOLD) continue;

    const score = titleScore * 0.6 + artistScore * 0.4;
    if (!best || score > best.score) best = { track: candidate, score };
  }

  return best?.track ?? null;
}
