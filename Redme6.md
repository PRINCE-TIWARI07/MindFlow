# MoodFlow — Music Streaming Platform

> A music streaming application focused on reliable song discovery, full-track playback, high-quality audio, and intelligent queue management.

## 1. Project Objective

Refactor MoodFlow into a reliable music streaming application inspired by Spotify's core listening experience.

The primary goal is to solve existing problems with missing songs, 30-second preview playback, inconsistent search results, and unreliable next-song selection.

**Development priorities:**

1. Reliable song search and catalog coverage.
2. Authorized full-length song playback.
3. Best available audio quality supported by the source.
4. Correct playlist and queue behavior.
5. Fast search responses and stable playback.
6. A clean, maintainable architecture.

Do not introduce unnecessary features, microservices, complex machine-learning systems, or additional dashboards unless they are required to solve these problems.

---

## 2. Core Requirements

### A. Reliable Song Discovery

Implement a unified search system that can find songs using:

- Song title.
- Artist name.
- Album name.
- Partial search queries.
- Common misspellings and alternate spellings.
- Newly available catalog entries.

Requirements:

- Use the selected music provider's supported search API.
- Normalize search queries.
- Rank exact matches above partial and fuzzy matches.
- Handle pagination correctly.
- Deduplicate results using provider IDs and ISRCs when available.
- Preserve songs with missing optional metadata.
- Handle rate limits, timeouts, and provider errors.
- Use a fallback catalog only when necessary and legally permitted.
- Distinguish missing catalog entries from unavailable playback sources.

Do not claim that a song is available until its metadata has been verified by a connected provider.

### B. Full-Length Music Playback

The current application uses short preview URLs, causing songs to stop after approximately 30 seconds.

Replace preview-only playback with an authorized full-track playback integration.

Requirements:

- Inspect the existing source of every playable track.
- Keep preview URLs separate from full-track playback sources.
- Integrate an appropriate licensed streaming provider or SDK.
- Support user authorization and subscription eligibility where required.
- Play the complete track when full playback is authorized.
- Preserve current playback when moving between tracks where possible.
- Handle unavailable tracks gracefully.
- Never simulate full playback by looping previews or modifying the progress bar.
- Do not scrape protected streaming services or bypass access restrictions.

If full playback is unavailable, clearly label the track as preview-only and provide an authorized alternative where possible.

**Important:** A metadata API does not automatically provide full-track streaming rights. The implementation must use a provider that explicitly supports the intended playback experience.

### C. Best Available Audio Quality

Build playback around the highest quality the authorized source actually provides.

Requirements:

- Use the provider's supported audio playback mechanism.
- Preserve the original stream quality when the provider permits it.
- Support quality selection only when the provider exposes multiple quality levels.
- Avoid unnecessary audio transcoding or recompression.
- Display verified quality information where available.
- Handle buffering, seeking, network interruptions, and track changes.
- Avoid claiming lossless or high-resolution audio unless the source confirms it.

Do not assume that every provider supports 320 kbps, FLAC, or lossless streaming.

### D. Correct Queue and Playlist Behavior

Implement deterministic playback-context rules.

**Playlist playback**
- Start with the selected playlist track.
- Play the remaining playlist tracks in order.
- Support shuffle and repeat.
- Do not insert unrelated recommendations into a normal playlist queue.

**Single-song playback**
- Start the selected song.
- Generate a radio queue based on song similarity and available listening history.
- Exclude unsuitable or unavailable tracks.
- Keep recommendations relevant to the selected song.

**Mood playback**
- Keep recommendations within the selected mood.
- If a specific mood playlist is selected, play tracks from that playlist.
- Do not introduce unrelated tracks into a strictly constrained mood queue.

**Manual queue**
- Play manually queued tracks before automatically generated recommendations.
- Preserve the user's selected ordering.

If browser autoplay is blocked, preserve the next track and offer a manual Play action.

---

## 3. Recommended Architecture

Use a simple architecture with one frontend, one backend, and one primary music provider.

```mermaid
flowchart TD
    A[React + TypeScript Frontend] --> B[Node.js + Express API]
    A --> C[Music Player SDK]
    B --> D[Music Catalog Adapter]
    B --> E[Playback Session Manager]
    B --> F[Search and Ranking]
    D --> G[Authorized Music Provider]
    F --> H[Search Results]
    H --> A
    E --> C
    C --> I[Full-Length Audio Playback]
```

### Architecture responsibilities

**Frontend**
- Search interface.
- Song and artist results.
- Music player.
- Playlist display.
- Playback queue.
- Playback status and errors.

**Backend**
- Search orchestration.
- Provider integration.
- Song metadata normalization.
- Result ranking and deduplication.
- User preferences and listening history where needed.
- Secure management of provider credentials.
- Playback authorization support.

**Music provider**
- Catalog metadata.
- Full-track playback where supported.
- Audio quality options where supported.
- Track availability and playback permissions.

The backend must not attempt to download or relay copyrighted recordings unless the provider and applicable licenses explicitly permit that usage.

---

## 4. Recommended Technology Stack

| Component | Technology |
|---|---|
| Frontend | React + TypeScript |
| Styling | Tailwind CSS |
| Backend | Node.js + Express + TypeScript |
| Validation | Zod |
| Database | PostgreSQL, if persistent catalog or user data is needed |
| ORM | Prisma, if PostgreSQL is used |
| Caching | Optional Redis |
| Playback | Authorized provider SDK or streaming integration |
| Testing | Vitest and integration tests |
| Deployment | Frontend and backend hosting appropriate to the provider |

Avoid adding a separate Python machine-learning service, vector database, message broker, or multiple catalog databases until the basic search and playback pipeline works reliably.

---

## 5. Unified Song Data Model

Normalize provider responses into a common application model.

```ts
export type Song = {
  id: string;
  provider: string;
  providerTrackId: string;

  title: string;
  artists: string[];
  album?: string;
  artworkUrl?: string;

  durationMs?: number;
  releaseDate?: string;

  previewUrl?: string;
  fullPlaybackAvailable: boolean;

  explicit?: boolean;
  isrc?: string;
};
```

The `fullPlaybackAvailable` property must represent verified provider capabilities, not an assumption based on the presence of a metadata record.

Do not expose protected streaming URLs or provider credentials unnecessarily.

---

## 6. Search Implementation Requirements

Create a single search service that hides provider-specific response formats.

Example interface:

```ts
export interface MusicProvider {
  searchSongs(
    query: string,
    options?: {
      limit?: number;
      cursor?: string;
    }
  ): Promise<{
    songs: Song[];
    nextCursor?: string;
  }>;
}
```

Implement provider adapters behind this interface. Keep provider-specific authentication, pagination, and error handling inside the adapter.

### Search pipeline

1. Validate the query.
2. Normalize whitespace and common punctuation.
3. Query the authorized music catalog.
4. Map provider responses into the common song model.
5. Rank results by title, artist, and album relevance.
6. Deduplicate results without merging distinct recordings incorrectly.
7. Return results and pagination information.
8. Handle provider failures without crashing the frontend.

Use external fallback providers only when their terms permit the intended use and the primary results are insufficient.

---

## 7. Playback Service

Separate catalog search from playback control.

The player should expose operations equivalent to:

```ts
interface PlaybackController {
  play(songId: string): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  setVolume(volume: number): void;
  getCurrentPosition(): number;
  getDuration(): number | undefined;
}
```

The actual implementation depends on the chosen provider's SDK and API.

### Playback state

Maintain a consistent state machine:

- `idle`
- `loading`
- `playing`
- `paused`
- `buffering`
- `ended`
- `error`

Update the UI from actual playback events instead of assuming that a play request succeeded.

### Playback error handling

- Handle browser autoplay restrictions.
- Handle expired authorization and unavailable tracks.
- Detect loading and network errors.
- Prevent duplicate play requests.
- Preserve queue state when a track fails.
- Provide retry and manual playback controls.
- Clean up old player instances and event listeners.

---

## 8. Minimal API Design

Use only the routes required by the current product.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/search?q=` | Search the music catalog |
| GET | `/api/v1/songs/:id` | Retrieve normalized song metadata |
| GET | `/api/v1/songs/:id/availability` | Check provider playback availability |
| GET | `/api/v1/playlists/:id` | Retrieve playlist tracks |
| GET | `/api/v1/users/me/history` | Retrieve listening history, if implemented |

Playback commands should use the selected provider SDK or the appropriate authorized backend endpoints. Do not invent a generic audio-stream endpoint if the provider requires its own playback SDK.

Validate every request and apply appropriate authentication and rate limits.

---

## 9. Implementation Roadmap

### Phase 1 — Audit the Existing Code

- [x] Identify the current music API.
- [x] Find the search request and response mapping.
- [x] Identify every use of `previewUrl` or `preview_url`.
- [x] Find the current audio player and queue manager.
- [x] Identify provider authorization requirements.
- [x] Document the current architecture before changing it.

### Phase 2 — Fix Song Discovery

- [x] Correct query normalization.
- [x] Fix filtering and result mapping.
- [x] Implement appropriate ranking.
- [x] Fix pagination.
- [x] Add provider error handling.
- [x] Verify catalog coverage with known search queries.

### Phase 3 — Replace Preview Playback

- [x] Select an authorized full-track playback provider.
- [x] Configure its developer credentials and authorization.
- [x] Integrate the provider's SDK.
- [x] Replace preview-only playback where full playback is supported.
- [x] Display preview-only status for unsupported tracks.
- [x] Verify actual playback duration.

### Phase 4 — Fix the Queue

- [x] Keep playlist playback within the active playlist.
- [x] Implement single-song radio playback.
- [x] Enforce mood constraints.
- [x] Preserve manually queued tracks.
- [x] Fix shuffle, repeat, and autoplay behavior.

### Phase 5 — Audio Quality and Reliability

- [x] Verify the actual audio quality provided by the source.
- [x] Test seeking and buffering.
- [x] Handle interrupted connections.
- [x] Fix playback-state inconsistencies.
- [x] Test browser autoplay restrictions.
- [x] Test provider authorization failures.

### Phase 6 — Verification

- [x] Search for known songs from different artists and genres.
- [x] Confirm that supported tracks play beyond 30 seconds.
- [x] Confirm that preview-only tracks are identified correctly.
- [x] Verify playlist ordering and queue transitions.
- [x] Test unavailable tracks and provider errors.
- [x] Verify that secrets are never exposed in frontend bundles.

---

## 10. Definition of Done

The refactor is complete when:

- Song searches return accurate results from the connected catalog.
- Missing songs are traceable to catalog coverage or a specific search failure.
- Search pagination works correctly.
- Authorized full-track playback replaces preview-only playback where supported.
- Preview-only songs are clearly identified.
- The application uses the best audio quality the source actually offers.
- Playlist, radio, mood, and manual queue behavior is consistent.
- Playback failures are recoverable.
- Provider credentials and streaming rights are handled correctly.
- Existing working features remain functional.



## ✅ Status — implemented

| Requirement | Where |
|---|---|
| A provider interface every catalogue plugs into | `server/src/providers/types.ts` |
| Audius (full-length tracks) | `server/src/providers/audius.ts` |
| iTunes Search API — huge catalogue, artwork, genre, per-country storefronts | `server/src/providers/itunes.ts` |
| Deezer — global catalogue, publishes the ISRC of a recording | `server/src/providers/deezer.ts` |
| Spotify — optional, adds a real BPM and musical key | `server/src/providers/spotify.ts` |
| Every catalogue is asked at once, a broken one never breaks the search | `searchProviders()` in `server/src/providers/index.ts` |
| The mood pools, the radio engine and the AI playlists all use them | `server/src/catalog.ts`, `server/src/playback/service.ts`, `server/src/generator.ts` |
| The same recording in two catalogues is merged, not thrown away | `mergeResults()` in `server/src/search/pipeline.ts` |
| The original recording wins over a cover | catalogue agreement + metadata completeness in `server/src/search/pipeline.ts` and `server/src/search/ranking.ts` |
| The mood engine works on tracks that only have a genre | `genreFallbackMood()` in `server/src/moods.ts` |
| Previews are marked as such in the UI | `isPreview` on the track, "Preview" chip in `web/src/components/TrackRow.tsx` |
| Which catalogues are connected | `GET /api/v1/providers`, shown in the sidebar |
| Tests for the adapters and the fan-out | `server/test/providers.test.ts` |
| Cursor pagination through the API and the UI | `server/src/search/cursor.ts`, `server/src/index.ts`, `web/src/components/SearchView.tsx` |
| One HTTP client for every catalogue: timeout, retries, `429`/`Retry-After`, backoff | `server/src/providers/http.ts` |
| A dropped connection retries before the track is skipped | `recover()` in `web/src/hooks/usePlayer.ts` |
| A JSON error page is never mistaken for playable audio | `probeStream()` in `server/src/playback/availability.ts` |
| Network verification of real catalogues | `server/test/verification.test.ts` (`MOODFLOW_NETWORK_TESTS=1`) |
| No provider secrets in the frontend sources or bundle | `server/test/secrets.test.ts` |
| Every API body is validated (Zod) and every client is rate limited | `server/src/validation.ts`, `server/src/rateLimit.ts` |
