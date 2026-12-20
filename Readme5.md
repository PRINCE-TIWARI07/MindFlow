
# 🔍 Reliable Music Search — TuneFlow

## Overview

TuneFlow aims to provide reliable music search so users can discover songs by title, artist, album, genre, language, or partial query.

Sometimes a song may not appear even when other searches work correctly. This can happen because of incomplete catalog coverage, strict matching, provider limitations, pagination, result filtering, or failed API requests.

This module focuses on identifying and resolving those issues through search diagnostics, relevance ranking, catalog fallback, and automated testing.

## 🎯 Objectives

- Improve search accuracy for song titles and artist names.
- Support partial queries, common misspellings, and alternate spellings.
- Identify why expected songs are missing.
- Integrate authorized external catalog providers when necessary.
- Handle pagination and API rate limits.
- Prevent valid songs from being removed by unnecessary filters.
- Deduplicate results from multiple sources.
- Separate song metadata availability from audio playback availability.
- Provide useful error messages when a provider fails.

## 🧩 Common Search Problems

| Problem | Possible cause | Solution |
|---|---|---|
| Song is not found | Song is absent from the catalog | Integrate an authorized catalog provider |
| Exact search works but partial search fails | Strict matching logic | Add partial and fuzzy matching |
| Misspelled titles return nothing | No typo tolerance | Implement similarity-based matching |
| New songs are missing | Catalog synchronization is delayed | Update the catalog through supported APIs |
| Correct song appears too low | Poor ranking | Improve relevance scoring |
| Some results disappear | Filtering or mapping errors | Inspect each processing stage |
| Only the first few results appear | Pagination or result limits | Implement provider-supported pagination |
| Search requests fail intermittently | Network issues, rate limits, or timeouts | Add controlled retries and graceful fallback |
| Song appears but cannot play | Source restrictions or unavailable audio | Check playback permissions and source availability |

## 🏗️ Search Architecture

```mermaid
flowchart TD
    A[User Search Query] --> B[Normalize Query]
    B --> C[Primary Catalog Search]
    C --> D[Validate and Map Results]
    D --> E[Evaluate Result Quality]
    E --> F{Sufficient Relevant Results?}
    F -->|Yes| G[Rank Results]
    F -->|No| H[Authorized Provider Fallback]
    H --> I[Merge and Deduplicate]
    I --> G
    G --> J[Return Search Results]
    J --> K[Record Search Metrics]
```

## 🔄 Search Pipeline

### 1. Query Normalization

Normalize user input before local matching:

- Trim leading and trailing whitespace.
- Normalize repeated spaces.
- Handle case differences.
- Normalize punctuation where appropriate.
- Preserve the original query for provider searches when useful.

### 2. Candidate Retrieval

Search the local catalog using:

- Exact title matching.
- Prefix matching.
- Partial title matching.
- Artist and album matching.
- Alternative titles and aliases.
- Fuzzy matching for misspellings.

If local results are insufficient, query an authorized external catalog provider.

### 3. Relevance Ranking

Rank results using a combination of:

- Exact title match.
- Title similarity.
- Artist match.
- Album match.
- Query-token coverage.
- Language and other relevant metadata.

Do not rank a track highly solely because it is popular. Search relevance should remain the primary objective.

### 4. Result Validation

- Validate required metadata.
- Preserve valid tracks even when optional fields are missing.
- Keep catalog availability separate from playback availability.
- Deduplicate tracks using provider identifiers and ISRCs when available.
- Preserve provider attribution and source identifiers.
- Respect provider-specific access and caching restrictions.

### 5. Pagination

- Respect the provider's maximum page size.
- Implement offsets or continuation tokens as documented.
- Avoid fetching every page unnecessarily.
- Support loading more results when required.
- Ensure pagination does not silently omit matching tracks.

## 🗄️ PostgreSQL Search Optimization

For projects using PostgreSQL, `pg_trgm` can improve typo-tolerant matching.

Enable the extension:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

Create indexes on the appropriate catalog columns:

```sql
CREATE INDEX IF NOT EXISTS songs_title_trgm_idx
ON songs USING GIN (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS songs_artist_trgm_idx
ON songs USING GIN (artist_name gin_trgm_ops);
```

Example search query:

```sql
SELECT
    id,
    title,
    artist_name,
    similarity(title, $1) AS title_score
FROM songs
WHERE
    title ILIKE '%' || $1 || '%'
    OR artist_name ILIKE '%' || $1 || '%'
    OR title % $1
    OR artist_name % $1
ORDER BY
    CASE
        WHEN LOWER(title) = LOWER($1) THEN 0
        WHEN LOWER(title) LIKE LOWER($1) || '%' THEN 1
        ELSE 2
    END,
    title_score DESC
LIMIT 30;
```

The query assumes a `songs` table with `title` and `artist_name` columns. Adapt the identifiers to the actual schema, and tune trigram thresholds and indexes using query plans and representative test data.

## 🔌 External Catalog Fallback

When the primary catalog produces insufficient relevant results:

1. Check the primary provider's response and status.
2. Evaluate relevance, not just the number of results.
3. Query an authorized fallback provider if appropriate.
4. Normalize and map the returned metadata.
5. Merge the results.
6. Remove duplicates.
7. Rank the combined results.
8. Return partial results if a provider fails but useful matches remain.

Example pseudocode:

```ts
async function searchSongs(query: string) {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [];
  }

  const primary = await searchPrimaryCatalog(normalizedQuery);

  if (hasSufficientRelevantResults(primary, normalizedQuery)) {
    return rankResults(primary, normalizedQuery);
  }

  try {
    const fallback =
      await searchAuthorizedFallback(normalizedQuery);

    return rankResults(
      deduplicateResults([...primary, ...fallback]),
      normalizedQuery
    );
  } catch (error) {
    // Preserve useful primary results if fallback fails.
    return rankResults(primary, normalizedQuery);
  }
}
```

The functions in this example are placeholders that must be implemented for the selected provider. Add timeouts, rate-limit handling, and suitable error reporting to the production implementation.

## 📊 Search Diagnostics

Track the following metrics:

- Search request count.
- Empty-result rate.
- Expected-song retrieval rate.
- Search latency.
- Provider error and timeout rates.
- Number of primary and fallback results.
- Number of tracks removed during validation.
- Duplicate-result rate.
- Pagination and continuation failures.

Use structured logs without exposing API keys, access tokens, or unnecessary personal information.

Example diagnostic event:

```json
{
  "event": "music_search_completed",
  "provider": "primary",
  "resultCount": 12,
  "fallbackUsed": true,
  "durationMs": 245
}
```

The values are illustrative. Use the actual measured values from your application.

## 🧪 Testing Strategy

Create regression tests for:

- Exact title searches.
- Partial title searches.
- Artist searches.
- Common misspellings.
- Alternate spellings and transliterations.
- Featured artists.
- Newly released tracks.
- Duplicate tracks.
- Tracks without optional artwork or preview URLs.
- Provider timeouts and rate limits.
- Empty responses.
- Pagination across multiple pages.
- Fallback provider failures.
- Ranking and deduplication behavior.

Maintain a known-query test set and evaluate whether the expected song appears within the first 10 or 20 results.

## 🔐 Reliability and Security

- Keep provider credentials on the backend.
- Never expose API secrets in frontend code.
- Validate and parameterize database queries.
- Respect provider rate limits and terms.
- Cache only metadata that the provider permits you to cache.
- Use bounded retries with backoff for transient errors.
- Avoid retrying permanent authorization or validation failures.
- Distinguish an unavailable song from an unavailable provider.
- Never treat metadata access as permission to stream the audio.

## ✅ Acceptance Criteria

- [ ] Exact title searches return expected matches.
- [ ] Partial and typo-tolerant matching works where supported.
- [ ] Artist and album searches return relevant results.
- [ ] Provider pagination does not silently truncate results.
- [ ] Missing local matches trigger an appropriate fallback.
- [ ] Valid results survive optional-field validation.
- [ ] Duplicate results are removed without losing distinct versions.
- [ ] Provider failures do not unnecessarily erase useful results.
- [ ] Search errors are observable through structured diagnostics.
- [ ] Regression tests cover known missing-song cases.
- [ ] Metadata and audio playback permissions are handled separately.

## 🚀 Implementation Roadmap

### Phase 1 — Diagnosis
- [ ] Identify the current music provider.
- [ ] Locate the frontend search function and backend search route.
- [ ] Inspect raw provider responses.
- [ ] Trace filtering, mapping, and pagination.

### Phase 2 — Search Quality
- [ ] Normalize queries.
- [ ] Implement exact, partial, and fuzzy matching.
- [ ] Improve relevance ranking.
- [ ] Add aliases and alternate spellings.

### Phase 3 — Catalog Coverage
- [ ] Evaluate provider coverage.
- [ ] Implement authorized catalog fallback.
- [ ] Add deduplication.
- [ ] Implement supported pagination and catalog updates.

### Phase 4 — Production Reliability
- [ ] Add structured diagnostics.
- [ ] Handle rate limits and timeouts.
- [ ] Add regression tests.
- [ ] Measure search quality and latency.

## 📚 References

- [PostgreSQL Full-Text Search](https://www.postgresql.org/docs/current/textsearch.html)
- [PostgreSQL `pg_trgm`](https://www.postgresql.org/docs/current/pgtrgm.html)
- [Prisma Documentation](https://www.prisma.io/docs)
- [Spotify Web API Documentation](https://developer.spotify.com/documentation/web-api)

---

**Project principle:** A reliable music-search engine requires both high-quality retrieval and sufficient catalog coverage. Search algorithms cannot return songs that none of the connected data sources provides.

---

## ✅ Status — implemented

| Requirement | Where |
|---|---|
| Query normalisation | `server/src/search/normalize.ts` |
| Local candidate retrieval (exact / prefix / partial / artist / album / fuzzy) | `server/src/search/index.ts` |
| Relevance ranking, popularity only as a tie-breaker | `server/src/search/ranking.ts` |
| Result validation, dedupe by id and by recording | `mergeResults()` in `server/src/search/pipeline.ts` |
| Provider pagination | `page` / `limit` on `GET /api/search`, `offset` in the Audius client |
| Authorised fallback provider when the primary is thin | `searchTracksFallback()` → `CATALOG_PROVIDERS` |
| Partial results survive a provider failure | the primary results are always kept |
| Structured diagnostics + counters | `server/src/search/diagnostics.ts`, `GET /api/search/metrics` |
| Regression tests for the known cases | `server/test/search.test.ts` |
| Metadata availability separate from playback availability | `Track.isStreamable` vs. `isEntitled()` |
