# architerture 
- if i search for the music in search section if i forget the whole name it caj suggest me the song that is releated to my search 
- also add the tranding songs sections where it ask about bollywood hollywood bhojpur etc like this 

# fix 
## 🎧 On-Demand Playback

Give users complete control over their listening experience with a Premium-style playback system.

### Features

- **Play Any Song:** Select and play any available track instantly.
- **Unlimited Skips:** Skip tracks without free-tier restrictions.
- **Queue Management:** Add, remove, reorder, and prioritize upcoming tracks.
- **Shuffle and Repeat:** Support shuffle, repeat-one, and repeat-all modes.
- **Instant Playback:** Minimize playback startup latency and buffering.
- **Autoplay:** Automatically recommend and play suitable songs when the current queue ends.
- **Persistent Queue:** Restore the playback queue across supported sessions.
- **Playback History:** Track recently played songs and listening progress.
- **Cross-Device Playback:** Synchronize playback state across supported devices.
- **Premium Entitlements:** Enforce playback permissions and subscription benefits on the backend.

### Playback Flow

```mermaid
flowchart TD
    A[User Selects a Song] --> B[Validate Access]
    B --> C[Load Authorized Audio]
    C --> D[Start Playback]
    D --> E[Update Queue and History]
    E --> F{Next Track Available?}
    F -->|Yes| G[Play Next Track]
    F -->|No| H[Generate Recommendations]
    H --> I[Rank Candidate Songs]
    I --> G
```

## 🤖 AI-Powered Playlist Generation

Create personalized music playlists using natural-language prompts, listening history, song metadata, and recommendation algorithms.

### Features

- **Natural-Language Prompts:** Generate playlists by describing the desired music experience.
- **Mood-Based Playlists:** Create playlists for relaxation, motivation, focus, happiness, or heartbreak.
- **Activity-Based Playlists:** Generate music for coding, workouts, studying, traveling, and meditation.
- **Personalized Recommendations:** Use listening history, liked songs, preferred artists, and genres.
- **Context-Aware Generation:** Consider the user's current mood, activity, language, and musical preferences when provided.
- **Artist and Genre Discovery:** Introduce relevant new artists and genres.
- **Smart Song Ordering:** Arrange tracks to create a coherent listening experience.
- **Playlist Editing:** Allow users to remove, replace, reorder, and regenerate tracks.
- **Regeneration:** Generate alternative playlists from the same prompt.
- **Save and Share:** Store generated playlists and optionally share them with other users.

### Example Prompts

- "Create a playlist for a late-night coding session with soft instrumental music."
- "Generate a Hindi romantic playlist featuring Arijit Singh and similar artists."
- "Create an energetic workout playlist that gradually increases in intensity."
- "Recommend relaxing acoustic songs for studying."
- "Generate a playlist based on my recently liked songs, including new artists."

### AI Playlist Generation Architecture

```mermaid
flowchart TD
    A[User Prompt] --> B[Prompt Understanding]
    B --> C[Extract Mood Genre Activity and Language]
    C --> D[Retrieve Matching Songs]
    D --> E[Apply User Preferences]
    E --> F[Rank and Diversify Tracks]
    F --> G[Generate Playlist Order]
    G --> H[Save Playlist]
    H --> I[User Feedback]
    I --> E
```

### Implementation Approach

1. Use an LLM to convert natural-language prompts into structured playlist requirements.
2. Retrieve candidate tracks from the authorized music catalog.
3. Use content-based filtering and user preferences to rank tracks.
4. Apply diversity and duplicate-removal rules.
5. Arrange the tracks into a suitable listening sequence.
6. Save the playlist and collect feedback to improve future recommendations.

**Important:** The LLM should select from real catalog entries rather than invent song titles or audio URLs. The backend must validate every selected track before saving the playlist.

### API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/playback/play` | Start playback for an authorized track |
| GET | `/api/v1/playback/queue` | Retrieve the current queue |
| POST | `/api/v1/playback/queue` | Add a track to the queue |
| PATCH | `/api/v1/playback/queue` | Reorder queued tracks |
| DELETE | `/api/v1/playback/queue/:songId` | Remove a queued track |
| POST | `/api/v1/playlists/generate` | Generate a playlist from a prompt |
| POST | `/api/v1/playlists/:id/regenerate` | Generate alternative tracks |
| POST | `/api/v1/playlists/:id/feedback` | Submit playlist feedback |


---

## ✅ Status — implemented

| Area | Where |
|---|---|
| Play any song, unlimited skips, shuffle/repeat, autoplay, persistent queue, history, cross-device sync | `server/src/playback/`, `web/src/hooks/usePlayer.ts` |
| Queue add / remove / reorder / prioritise | `POST|PATCH|DELETE /api/v1/playback/queue` |
| Premium entitlements on the backend | `isEntitled()` in `server/src/index.ts` — a track without a playable source is rejected with `403` |
| `POST /api/v1/playback/play` | `server/src/index.ts` — starts playback and builds the queue for the given context |
| Natural-language playlist generation | `server/src/requests.ts` + `server/src/generator.ts` |
| Personalised generation (history, current mood, favourite artists) | `buildGenerationContext()` in `server/src/index.ts` |
| Artist / genre discovery | `GET /api/v1/playlists/discover` |
| Playlist editing (remove, replace, reorder, regenerate) | `PATCH|PUT /api/v1/playlists/:id/tracks`, `POST /api/v1/playlists/:id/regenerate` |
| Save and share | `GET /api/v1/playlists/:id/share`, `GET /api/v1/share/:id`, `web/src/components/ShareView.tsx` |
