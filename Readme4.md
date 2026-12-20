## 🎵 Context-Aware Playback and Smart Queue Engine

TuneFlow implements a context-aware playback system inspired by modern music streaming platforms. The recommendation engine determines the next track based on the user's playback source, selected playlist, mood, listening history, and queue settings.

The goal is to provide predictable playlist playback while supporting personalized, radio-style discovery when users play individual songs.

### 1. Playback Modes

#### A. Playlist Mode

When a user starts playback from a playlist, the playlist becomes the active playback context.

**Expected behavior:**

- Play songs from the selected playlist.
- Preserve the playlist's ordering unless shuffle is enabled.
- When a song finishes, select the next eligible song from the same playlist.
- When the playlist ends, stop playback or continue according to the configured repeat mode.
- If shuffle is enabled, randomly select tracks from the active playlist.
- Never add unrelated recommendation tracks to the playlist queue unless the user explicitly enables a playlist-extension feature.
- Support repeat-one and repeat-playlist modes.

Example:

```text
User opens: Romantic Hindi Playlist

Current song: Heeriye
    ↓
Next song: O Maahi
    ↓
Next song: Apna Bana Le
    ↓
Next song: Ranjha
```

All tracks must belong to the active playlist.

#### B. Single-Song Radio Mode

When a user starts an individual song from Search, Home, or a song recommendation without an active playlist context, TuneFlow creates a personalized radio queue.

**Expected behavior:**

- Start with the selected song.
- Generate candidate tracks using the selected song's characteristics.
- Consider the user's listening history and liked tracks.
- Use artist, genre, mood, language, and musical similarity.
- Apply collaborative filtering when sufficient listening data exists.
- Introduce relevant discoveries while avoiding repetitive recommendations.
- Continue generating recommendations as the queue runs low.

Example:

```text
User plays: A romantic Hindi song
    ↓
Selected song plays
    ↓
Similar song from a related artist
    ↓
Another song matching the user's taste
    ↓
A relevant new discovery
```

Radio mode may recommend tracks that are not part of any existing playlist.

#### C. Mood Mode

When a user selects a mood, such as Romantic, Focus, Workout, or Relax, TuneFlow creates a mood-constrained playback context.

**Expected behavior:**

- Set the selected mood as the active playback context.
- Retrieve tracks that match the selected mood.
- Prefer tracks from the selected mood playlist when one is explicitly chosen.
- Generate additional tracks only from the permitted mood catalog when mood-radio mode is enabled.
- Prevent recommendations from unrelated moods from entering the queue.
- Preserve mood constraints during shuffle and autoplay.

Example:

```text
Selected mood: Romantic

Allowed:
- Romantic Hindi songs
- Romantic acoustic tracks
- Other tracks classified as romantic

Not allowed:
- Heavy workout music
- Unrelated high-energy tracks
```

Mood classification should use available metadata, curated labels, or a validated music-classification model rather than relying only on song titles.

#### D. Manual Queue Mode

Users can add specific tracks to the upcoming queue.

**Expected behavior:**

- Manually queued tracks take priority over automatic recommendations.
- Preserve the user's chosen order.
- Apply the active playback context to automatically generated tracks.
- Keep manual queue items distinct from playlist membership.
- Avoid deleting or reordering manual queue items when recommendations refresh.

---

## 🧠 2. Playback Context Model

Each playback session must maintain an explicit context.

```ts
type PlaybackContext =
  | {
      type: "playlist";
      playlistId: string;
      shuffle: boolean;
      repeat: "off" | "one" | "all";
    }
  | {
      type: "radio";
      seedSongId: string;
      shuffle: boolean;
    }
  | {
      type: "mood";
      mood: string;
      playlistId?: string;
      source: "playlist" | "generated";
      shuffle: boolean;
    };

type QueueItem = {
  songId: string;
  source: "playlist" | "manual" | "radio" | "mood";
  addedBy: "user" | "system";
};

type PlaybackState = {
  currentSongId: string | null;
  context: PlaybackContext | null;
  queue: QueueItem[];
  isPlaying: boolean;
};
```

The active context must be updated whenever the user starts playback from a different source.

For example, selecting a song from a Romantic playlist should activate playlist context, while selecting a standalone song from Search should start radio context.

---

## ⚙️ 3. Next-Song Selection Algorithm

The next-song mechanism must determine the playback context before generating the next track.

```mermaid
flowchart TD
    A[Current Song Ends] --> B{Manual Queue Has Songs?}
    B -->|Yes| C[Play Next Manual Queue Item]
    B -->|No| D{Active Playback Context}

    D -->|Playlist| E[Select Next Playlist Track]
    D -->|Radio| F[Generate Personalized Candidates]
    D -->|Mood| G[Retrieve Mood-Matching Candidates]

    E --> H[Validate Track and Playback Access]
    F --> I[Rank by Similarity and User Taste]
    G --> J[Apply Mood Constraints]

    I --> H
    J --> H

    H --> K{Valid Next Track?}
    K -->|Yes| L[Update Player and Queue]
    K -->|No| M[Retry Within Context or Stop]
    L --> N[Collect Listening Feedback]
```

### Selection rules

1. Process manual queue items first.
2. If repeat-one is active, replay the current track according to the playback settings.
3. If playlist context is active, select the next eligible playlist track.
4. If radio context is active, select the highest-ranked eligible recommendation.
5. If mood context is active, select a track that satisfies the mood constraints.
6. Exclude already queued tracks when appropriate.
7. Verify that the track exists and its audio source is playable.
8. If no valid track exists, retry within the active context or stop playback gracefully.
9. Record playback events to improve future recommendations.

Repeat-one, manual queue priority, and end-of-playlist behavior must be implemented in a consistent order and covered by tests.

---

## 🎯 4. Recommendation Engine

For radio mode, use a hybrid ranking system based on:

- Song similarity
- User listening history
- Favorite artists and genres
- Language preferences
- Mood compatibility
- Collaborative filtering
- Discovery value
- Recently played tracks and queue exclusions

Example scoring formula:

```ts
type RecommendationFeatures = {
  songSimilarity: number;
  userPreference: number;
  moodCompatibility: number;
  collaborativeScore: number;
  discoveryScore: number;
};

function scoreRecommendation(
  f: RecommendationFeatures
): number {
  return (
    0.30 * f.songSimilarity +
    0.30 * f.userPreference +
    0.20 * f.moodCompatibility +
    0.15 * f.collaborativeScore +
    0.05 * f.discoveryScore
  );
}
```

These weights are initial heuristics, not Spotify's proprietary formula. Tune them using offline evaluation and actual user feedback.

**Context restrictions override recommendation scores.** A high-scoring workout song must never enter a strictly romantic playlist just because the recommendation model predicts that the user may like it.

---

## 🗄️ 5. Backend Responsibilities

The Node.js and Express backend must:

- Maintain the active playback context.
- Create queues based on the source where playback started.
- Retrieve ordered playlist tracks.
- Generate radio candidates.
- Apply mood and playlist constraints.
- Manage manual queue priority.
- Handle shuffle and repeat modes.
- Avoid duplicate recommendations.
- Validate track availability and authorization.
- Record playback events and feedback.

PostgreSQL should store playlist membership, track metadata, and listening history. Redis may cache recommendation candidates and temporary playback state.

The frontend should display playback state and send user actions to the backend. The backend remains responsible for validating queue operations and generating recommendations.

---

## 🧪 6. Acceptance Criteria

- [ ] Playing a playlist keeps playback within that playlist.
- [ ] Playlist order is preserved when shuffle is disabled.
- [ ] Playlist shuffle selects tracks only from the active playlist.
- [ ] Playing a standalone song starts personalized radio mode.
- [ ] Radio recommendations use listening history and song similarity.
- [ ] Selecting a mood enforces the corresponding mood constraints.
- [ ] Manual queue items play before automatic recommendations.
- [ ] Repeat-one and repeat-all work consistently.
- [ ] Changing playback sources updates the active context.
- [ ] Queue refreshes do not overwrite manually queued songs.
- [ ] Unavailable tracks are skipped safely without corrupting queue state.
- [ ] If autoplay is blocked by the browser, the player preserves the next track and offers a manual Play action.
- [ ] Automated tests verify playlist, radio, mood, shuffle, repeat, and manual queue behavior.

---

## 🚀 Implementation Order

1. Implement the playback context model.
2. Build deterministic playlist queue selection.
3. Add shuffle, repeat, and manual queue handling.
4. Implement standalone-song radio mode.
5. Add listening history and personalized ranking.
6. Add mood-based retrieval and strict filtering.
7. Integrate Redis caching and background recommendation generation.
8. Add comprehensive queue and playback tests.

The priority is to make queue selection deterministic and context-aware first. Once the playback rules work reliably, improve recommendation quality with machine learning.

---

## ✅ Status — implemented

| Requirement | Where |
|---|---|
| Playback context model (playlist / radio / mood) | `server/src/playback/context.ts`, `server/src/types.ts` |
| Queue items with `source` and `addedBy` | `server/src/playback/state.ts` |
| Deterministic next-song selection | `server/src/playback/engine.ts` (`selectNextTrack`) — manual → repeat one → queued context item → fresh candidate → stop |
| Hybrid recommendation engine | `server/src/playback/recommender.ts` (`scoreRecommendation`) |
| Backend owns context, queues, constraints, shuffle/repeat, validation, events | `server/src/playback/service.ts` + `server/src/index.ts` |
| Playlist order preserved / shuffle stays inside the playlist | `buildQueueForContext()` in `server/src/playback/service.ts` |
| Radio mode uses history and song similarity | `rankRecommendations()` with `buildHistorySignal()` |
| Mood constraints are strict | the mood filter ignores the popularity tie-breaker (`scoreAgainstMood(..., { popularity: false })`) |
| Manual queue plays first, survives queue refreshes | `isManual()` + `buildQueue({ existing })` + `refillQueue()` |
| Unavailable tracks are skipped safely | `isPlayable()` guards every queue write |
| Autoplay blocked → next track kept, manual play offered | `web/src/hooks/usePlayer.ts` + `web/src/lib/audio.ts` |
| Automated tests for playlist, radio, mood, shuffle, repeat and manual queue | `server/test/queue-engine.test.ts` (64 tests in total) |
