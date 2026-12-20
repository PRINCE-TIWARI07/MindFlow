/**
 * A local catalogue index.
 *
 * Every track the app has ever seen (search results, mood pools, trending
 * shelves, playlists, listening history) is kept here. It gives the search
 * pipeline a place to look for exact / prefix / partial / fuzzy matches and
 * gives the radio engine a catalogue to pull similar tracks from.
 */

import { coverage, foldTitle, similarity, tokenize } from './normalize.js';
import type { Track } from '../types.js';

interface IndexedTrack {
  track: Track;
  titleFolded: string;
  artistFolded: string;
  albumFolded: string;
  haystack: string;
}

const MAX_TRACKS = 4000;

export class CatalogIndex {
  private byId = new Map<string, IndexedTrack>();
  private order: string[] = [];

  add(track: Track): void {
    if (!track?.id || this.byId.has(track.id)) return;
    const titleFolded = foldTitle(track.title);
    const artistFolded = foldTitle(track.artist);
    const albumFolded = foldTitle(track.album ?? '');
    const haystack = [titleFolded, artistFolded, albumFolded, (track.genre ?? '').toLowerCase(), track.tags.join(' ').toLowerCase()].join(' ');

    this.byId.set(track.id, { track, titleFolded, artistFolded, albumFolded, haystack });
    this.order.push(track.id);
    if (this.order.length > MAX_TRACKS) {
      const removed = this.order.shift();
      if (removed) this.byId.delete(removed);
    }
  }

  addMany(tracks: Track[]): void {
    for (const track of tracks) this.add(track);
  }

  get(id: string): Track | undefined {
    return this.byId.get(id)?.track;
  }

  get size(): number {
    return this.byId.size;
  }

  all(): Track[] {
    return this.order.map((id) => this.byId.get(id)!.track);
  }

  /**
   * Local retrieval: exact title, prefix title, partial title, artist, album
   * and typo-tolerant fuzzy matches.
   */
  match(query: string, limit = 40): Track[] {
    const normalized = query.toLowerCase().trim();
    if (!normalized) return [];
    const folded = foldTitle(query);
    const tokens = tokenize(query);

    const scored: { track: Track; score: number }[] = [];

    for (const entry of this.byId.values()) {
      const { track, titleFolded, artistFolded, albumFolded, haystack } = entry;
      let score = 0;

      if (titleFolded === folded) score += 120;
      else if (titleFolded.startsWith(folded)) score += 80;
      else if (titleFolded.includes(folded)) score += 55;
      else if (artistFolded === folded) score += 60;
      else if (artistFolded.startsWith(folded)) score += 45;
      else if (artistFolded.includes(folded)) score += 30;
      else if (albumFolded.includes(folded)) score += 25;
      else if (titleFolded.includes(normalized)) score += 40;

      if (score === 0 && tokens.length) {
        const titleSim = similarity(folded, titleFolded);
        const artistSim = similarity(folded, artistFolded);
        const best = Math.max(titleSim, artistSim);
        if (best >= 0.55) score += best * 45;
        else if (best >= 0.35) score += best * 18;
      }

      if (score === 0) {
        const covered = coverage(tokens, haystack);
        if (covered >= 0.99) score += 12;
      }

      if (score > 0) scored.push({ track, score });
    }

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((entry) => entry.track);
  }
}

export const catalogIndex = new CatalogIndex();
