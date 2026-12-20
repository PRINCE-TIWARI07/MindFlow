/**
 * The Audius provider.
 *
 * Audius is the only catalogue that streams the complete track without an
 * account, so it stays the first provider the app asks.
 */

import { getTrack as audiusGetTrack, searchTracks as audiusSearch } from '../audius.js';
import {
  offsetCursor,
  resolveOffset,
  type CatalogueProvider,
  type ProviderPage,
  type ProviderSearchOptions,
} from './types.js';

export async function searchAudius(
  query: string,
  options: ProviderSearchOptions = {},
): Promise<ProviderPage> {
  const limit = options.limit ?? 25;
  const offset = resolveOffset(options);
  const tracks = await audiusSearch({ query, limit, offset });

  // Audius does not publish a total, so a full page is the only signal that
  // another page might exist.
  const hasMore = tracks.length > 0 && tracks.length >= Math.min(limit, 50);
  return { tracks, ...(hasMore ? { nextCursor: offsetCursor(offset + tracks.length) } : {}) };
}

export const audiusProvider: CatalogueProvider = {
  id: 'audius',
  label: 'Audius',
  audio: 'full',
  enabled: () => true,
  search: searchAudius,
  get: (id: string) => audiusGetTrack(id),
};
