/**
 * The provider registry.
 *
 * Every catalogue the app can search is registered here. `searchProviders`
 * fans out across all of them, keeps whatever answers, and reports which
 * provider each result came from.
 *
 * A provider that is slow, rate limited or simply not reachable never breaks
 * the search — the other providers still answer.
 */

import type { Track } from '../types.js';
import { audiusProvider } from './audius.js';
import { deezerProvider } from './deezer.js';
import { itunesProvider } from './itunes.js';
import { spotifyProvider } from './spotify.js';
import {
  parseScopedId,
  type CatalogueProvider,
  type ProviderReport,
  type ProviderSearchOptions,
} from './types.js';

export const PROVIDERS: CatalogueProvider[] = [
  audiusProvider,
  itunesProvider,
  deezerProvider,
  spotifyProvider,
];

export function activeProviders(): CatalogueProvider[] {
  return PROVIDERS.filter((provider) => {
    try {
      return provider.enabled();
    } catch {
      return false;
    }
  });
}

/** Look a track up in whichever catalogue it came from. */
export async function getTrackFromProviders(id: string): Promise<Track | null> {
  const { provider, rawId } = parseScopedId(id);
  const match = PROVIDERS.find((candidate) => candidate.id === provider);
  if (!match?.get) return null;
  try {
    return await match.get(rawId);
  } catch {
    return null;
  }
}

export interface ProviderSearchReport extends ProviderReport {
  ids: string[];
}

export interface MultiProviderResult {
  tracks: Track[];
  reports: ProviderSearchReport[];
  /** The cursor each catalogue handed back for its next page. */
  cursors: Record<string, string>;
  /** True when at least one catalogue has another page. */
  hasMore: boolean;
}

/**
 * Search every enabled provider at once. The results are merged; the caller
 * ranks and de-duplicates them.
 *
 * Each catalogue is paged independently: `cursors` carries the cursor it
 * returned last time, and the result reports what it returned this time. A
 * catalogue that has no next page simply has no cursor.
 */
export async function searchProviders(
  query: string,
  options: ProviderSearchOptions & {
    providers?: CatalogueProvider[];
    /** Only ask these catalogues. */
    providerIds?: string[];
    /** Per-catalogue cursors from a previous page. */
    cursors?: Record<string, string>;
  } = {},
): Promise<MultiProviderResult> {
  const providers = options.providers
    ? options.providers
    : options.providerIds
      ? activeProviders().filter((provider) => options.providerIds!.includes(provider.id))
      : activeProviders();
  const limit = options.limit ?? 25;

  const settled = await Promise.all(
    providers.map(async (provider) => {
      const providerStarted = Date.now();
      try {
        const page = await provider.search(query, {
          ...options,
          limit,
          cursor: options.cursors?.[provider.id],
        });
        const report: ProviderSearchReport = {
          id: provider.id,
          label: provider.label,
          audio: provider.audio,
          count: page.tracks.length,
          ok: true,
          durationMs: Date.now() - providerStarted,
          ids: page.tracks.map((track) => track.id),
        };
        return { page, report };
      } catch (err) {
        const report: ProviderSearchReport = {
          id: provider.id,
          label: provider.label,
          audio: provider.audio,
          count: 0,
          ok: false,
          error: (err as Error).message,
          durationMs: Date.now() - providerStarted,
          ids: [],
        };
        return { page: { tracks: [] as Track[] }, report };
      }
    }),
  );

  const tracks: Track[] = [];
  const cursors: Record<string, string> = {};
  for (const result of settled) {
    tracks.push(...result.page.tracks);
    if (result.page.nextCursor) cursors[result.report.id] = result.page.nextCursor;
  }

  return {
    tracks,
    reports: settled.map((result) => result.report),
    cursors,
    hasMore: Object.keys(cursors).length > 0,
  };
}

/** A short summary of what each provider can offer. */
export function providerCatalogue(): {
  id: string;
  label: string;
  audio: string;
  enabled: boolean;
}[] {
  return PROVIDERS.map((provider) => ({
    id: provider.id,
    label: provider.label,
    audio: provider.audio,
    enabled: provider.enabled(),
  }));
}
