# MoodFlow 🎧

A no-login web app that plays music **according to your mood**.

Play one song → MoodFlow reads its mood metadata → it lines up the **next three songs
in that mood** automatically. Change the mood (sad, emotional, romantic, party…) and
the queue follows the new mood instantly. Playlists and mood-based suggestions are
built in.

```
open the app → press play → the next 3 songs match the mood of the song you played
```

---

## Features

| | |
|---|---|
| 🎭 **Mood detection** | Every track is scored against 10 moods using its mood tag, genre, tags, title and BPM. The best match becomes the active mood. |
| 🔁 **Auto queue of 3** | After a song starts, the next three songs are picked from the detected mood (different artists, no repeats). |
| 🧭 **Context-aware queue** | Every session has an explicit context — **playlist**, **radio** or **mood**. The queue is built from that context and never mixes sources. |
| 🙋 **Manual queue wins** | Songs you add yourself always play before the automatic recommendations, and a queue refresh never removes them. |
| 📻 **Personalised radio** | A standalone song starts a radio station: similar tracks ranked by song similarity, your listening history, mood fit, artist co-occurrence and discovery value. |
| 🎚️ **Instant mood switch** | Click any mood and the queue is rebuilt around it right away. The mood can also be locked so auto-detection stops overriding you. |
| 📻 **Mood radio** | Each mood station has its own suggestion shelf, live from the catalogue. |
| 🔎 **Smart search** | Type two letters and you get "did you mean" suggestions plus matching tracks you can play instantly — even if you only half-remember the name. |
| 🌍 **Four catalogues** | Every search asks **Audius**, **iTunes**, **Deezer** and (optionally) **Spotify** at once, so the queue is not limited to one corner of the world. |
| 🔥 **Trending** | Language-aware trending shelves: Bollywood, Hollywood, Bhojpuri, Punjabi, Tamil, Telugu, K-pop, Hindi, Lo-fi, Hip-Hop. |
| ▶️ **Full playback** | Shuffle, repeat (off / all / one), queue add / remove / reorder, instant playback, unlimited skips, autoplay when the queue ends. |
| 🛡️ **Blocked playback handled** | Autoplay restrictions, unsupported sources and network errors are told apart, the track is kept and a manual play action is offered. |
| 💾 **Persistent queue + history** | The queue lives on the server, so it survives a refresh and follows you to another tab or device. Recently played songs keep their listening position. |
| 📂 **Playlists** | Create, rename, delete, reorder, replace songs, add/remove songs, play a playlist. Stored on the server, no account needed. |
| 🔗 **Share** | Every playlist has a share link that opens a read-only view. |
| ✨ **AI playlist generation** | Describe the music in plain words ("a late-night coding session with soft lo-fi") and the engine writes a playlist — mood, activity, language, genre and tempo are all understood, and only real catalogue tracks are saved. Regenerate for a different take, then rate it. |
| 🎨 **Mood theming** | The whole UI (gradients, glow, accents) re-tints itself to the active mood. |
| ⌨️ **Shortcuts** | `Space` play/pause · `→` next · `←` previous · `/` focus search |

---

## Stack

- **Backend** — Node 22 + Express + TypeScript (`server/`)
- **Frontend** — React 18 + Vite + TypeScript (`web/`)
- **Music** — four public catalogues, no account needed:
  - **[Audius](https://audius.co)** — full-length tracks that stream straight from their
    CDN, and the richest mood/genre/tags/BPM metadata
  - **iTunes Search API** — one of the largest catalogues in the world, with artwork,
    genre, release date and per-country storefronts
  - **Deezer** — another global catalogue, and the only one that publishes the ISRC
    of a recording
  - **Spotify** (optional) — enabled with `SPOTIFY_CLIENT_ID` and
    `SPOTIFY_CLIENT_SECRET`; it is the only source of real BPM and musical keys

  The catalogues that only publish a 30 second preview are marked as such in the UI.
  Metadata availability is never treated as permission to stream audio.
- **Tests** — the Node test runner (`node --test` via `tsx`), no extra framework.

No sign-in, no signup, no database server — playlists live in
`server/data/playlists.json` and the shared queue in `server/data/playback.json`.

---

## Run it

```bash
npm install
npm run dev          # server on :8787, web on :5173  →  http://localhost:5173
```

Optional — enable the Spotify catalogue (adds real BPM and musical keys):

```bash
export SPOTIFY_CLIENT_ID=...      # from your Spotify developer account
export SPOTIFY_CLIENT_SECRET=...
```

The credentials stay on the backend; the browser never sees them.

Optional — API protection (defaults shown). This is generous enough for normal
use and exists to stop a runaway client from burning catalogue quota:

```bash
export MOODFLOW_RATE_LIMIT=600          # requests per client per window
export MOODFLOW_RATE_WINDOW_MS=60000    # window length in milliseconds
```

Production build:

```bash
npm run build
npm start            # single server on :8787 serving the built app + API
```

Other scripts:

```bash
npm run typecheck    # tsc for both workspaces
npm test             # server unit + regression tests
```

---

## How the mood engine works

`server/src/moods.ts` defines the taxonomy — 10 moods (romantic, sad, emotional,
chill, happy, energetic, party, focus, dark, dreamy). Each mood carries:

- **keywords** — matched against the track's mood tag, tags and title
- **genres** — preferred genres
- **bpmRange** — tempo sweet spot
- **queries** — search seeds used to build the mood's catalogue

Scoring (`scoreAgainstMood`) adds up: mood-tag match (7) > tag match (3) > genre match
(4) > title keyword (1.5) > BPM fit (1.5), with play count only ever as a tie-breaker.
`analyzeTrack` runs every mood, returns the winner with a confidence share and the
evidence that produced it (shown in the UI as *"mood tag 'Romantic' • tag 'love'…"*).

Catalogue (`server/src/catalog.ts`): for a mood, several searches plus trending are
merged, de-duplicated, scored and cached for 10 minutes. Queues are picked from that
pool with artist diversity so three consecutive songs are not three songs by the same
artist. Popular moods are pre-warmed at server start.

## How the smart queue works

Every session keeps an explicit **playback context** (`server/src/playback/context.ts`):

| Context | Where the next songs come from |
|---|---|
| `playlist` | only that playlist, in its order (shuffled inside the playlist when shuffle is on) |
| `radio` | similar tracks, ranked by the recommendation engine |
| `mood` | only tracks whose metadata really matches the mood |

Queue entries remember their origin (`playlist` / `manual` / `radio` / `mood`) and who
added them (`user` / `system`), so the user's own picks are never mixed up with the
engine's suggestions.

The next song is chosen by `selectNextTrack` (`server/src/playback/engine.ts`) in a
fixed, testable order:

1. **manual queue items** the user added (their order is preserved)
2. **repeat one** replays the current track
3. an **automatic queue item** that already belongs to the active context
4. a **fresh candidate** generated inside the active context
5. nothing left → playback stops gracefully

Context restrictions always override recommendation scores: a great workout track
never enters a romantic playlist just because the numbers like it.

Radio ranking (`server/src/playback/recommender.ts`) is a hybrid score:

```
0.30 · songSimilarity   0.30 · userPreference   0.20 · moodCompatibility
0.15 · collaborativeScore   0.05 · discoveryScore
```

`songSimilarity` compares artist, genre, mood, tags, title tokens and BPM against the
seed song; `userPreference` comes from the listening history; `moodCompatibility` uses
the mood of the seed; `collaborativeScore` uses artist co-occurrence in the history;
`discoveryScore` rewards artists you have not heard recently. An artist cap keeps one
singer from taking over the queue.

## How the catalogues work

`server/src/providers` holds one adapter per music catalogue. They all answer with
the same `Track` shape, so nothing downstream cares where a track came from.

| Provider | Audio | Needs a key | Notes |
|---|---|---|---|
| Audius | full track | no | the richest mood / genre / tags / BPM metadata |
| iTunes | 30s preview | no | artwork, genre, release date, per-country storefronts |
| Deezer | 30s preview | no | publishes the ISRC of every recording |
| Spotify | 30s preview | optional | audio features: real BPM and musical key |

`searchProviders` asks every enabled catalogue at once and keeps whatever answers —
a provider that is slow, rate limited or unreachable only loses its own results.
Each answer is reported per provider, so the diagnostics show which catalogue
contributed what.

The tracks that come back are merged rather than thrown away: when two catalogues
carry the same recording, the richer metadata wins and a full track always beats a
30 second preview.

Search results are ranked by relevance first. Popularity is only a tie-breaker,
and two extra signals help the *original* recording win over a cover:

- **catalogue agreement** — a recording several catalogues carry is very likely the
  one the user meant
- **metadata completeness** — a release with artwork, an album, a genre and a date
  is a real release, a bare upload of a cover is not

The mood engine also learned to work without a mood tag: when a track only has a
genre, the genre decides the mood (`genreFallbackMood`).

## How search works

`server/src/search` runs one pipeline for every query:

```
normalise → local index → primary provider → fallback provider
          → merge + dedupe → relevance ranking → paginate → diagnostics
```

- **Local index** (`search/index.ts`) — every track the app has ever seen (search
  results, mood pools, trending shelves, playlists, history) is kept, so exact,
  prefix, partial, artist, album and typo-tolerant fuzzy matches are instant.
- **Providers** (`providers/`) — every enabled catalogue is queried at once and the
  answers are merged. When a provider returns too little that is actually relevant,
  the others fill the gap.
- **Dedupe** — tracks are de-duplicated by provider id and by recording
  (title + artist + length). Distinct versions of a song are kept.
- **Ranking** (`search/ranking.ts`) — exact title, title similarity, artist, album,
  token coverage, genre and mood. Popularity is only ever a tie-breaker (max 6 points).
- **Validation** — a track without an id or title is dropped; optional fields such as
  artwork are never required, and catalogue availability stays separate from audio
  playback availability.
- **Diagnostics** (`search/diagnostics.ts`) — every search emits one structured
  `music_search_completed` event and the aggregate counters are exposed at
  `/api/search/metrics`.

### Pagination

Search is **cursor based**, not page based — a page can shift while catalogue
results change, and a cursor cannot silently repeat or skip a song.

```
GET /api/search?q=kesariya&limit=10
→ { tracks: [...], pagination: { limit: 10, hasMore: true, nextCursor: "eyJ2Ijox…" } }

GET /api/search?q=kesariya&limit=10&cursor=eyJ2Ijox…
→ the next page (the cursor carries the query, the ids already seen and each
  catalogue's own position)
```

- `nextCursor` is omitted when there is nothing left.
- `limit` is clamped to `1…50` (default `25`).
- A cursor is only honoured for the query it was issued for; a stale cursor from
  a different search is ignored instead of mixing two result sets.
- A cursor is capped (`MAX_SEEN = 500` ids) so it cannot grow without bound.

### Provider reliability

Catalogue requests go through one shared client (`providers/http.ts`): a 12 s
timeout, two retries with exponential backoff and jitter, `429`/`Retry-After`
honoured up to 15 s, and immediate failure on other `4xx`. A provider that still
fails only loses its own results — the other catalogues and the local index still
answer, and the failure is reported in the diagnostics.

## How AI playlist generation works

1. **Prompt understanding** (`server/src/requests.ts`) — the sentence is parsed into a
   `PlaylistRequest`: activity (coding, workout, study, travel, sleep, party, focus…),
   mood, language (bollywood, hindi, bhojpuri, punjabi, tamil, k-pop, latin…), genre,
   energy level and free keywords. The parser is deterministic, so a playlist is
   reproducible and never invents song titles.
2. **Retrieval** (`server/src/generator.ts`) — the request turns into catalogue
   searches, which are merged with trending.
3. **Ranking + diversity** — tracks are scored against the request, then picked with an
   artist cap so one singer cannot take over the playlist.
4. **Ordering** — "gradually increases" style prompts get a BPM ramp, everything else
   keeps relevance order.
5. **Validation** — every track is checked (id, stream URL, streamable, sane length)
   before it is written to `server/data/playlists.json`. The UI shows the parsed intent
   so you can see how your prompt was understood.

---

## API

The same router is mounted at `/api` and `/api/v1`.

Every request body is validated with Zod (`server/src/validation.ts`). The API is
rate limited per client: responses carry `RateLimit-Limit`, `RateLimit-Remaining`
and `RateLimit-Reset`, and an exhausted budget is answered with `429` and
`Retry-After` (default 600 requests/minute). There is no sign-in because the app
is single-user and local — provider credentials never leave the backend.

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/moods` | Mood taxonomy |
| GET | `/api/providers` | The music catalogues that are connected |
| GET | `/api/search?q=&limit=&cursor=` | Track search (cursor pagination, full pipeline) |
| GET | `/api/search/suggest?q=` | "Did you mean" + matching tracks |
| GET | `/api/search/metrics` | Search diagnostics counters |
| GET | `/api/trending/categories` | Trending shelves |
| GET | `/api/trending?category=bollywood` | Trending tracks for a language/style |
| GET | `/api/trending/overview` | Every trending shelf at once |
| GET | `/api/tracks/:id` | Track details + analysis |
| POST | `/api/analyze` | Mood analysis for any track payload |
| GET | `/api/moods/:moodId/queue?count=3&exclude=ids` | The next N songs for a mood |
| GET | `/api/moods/:moodId/suggestions?limit=12` | Mood radio shelf |
| GET | `/api/playback/state` | Shared queue + player state |
| PUT | `/api/playback/state` | Update repeat / shuffle / position |
| GET | `/api/playback/context` | The active playback context |
| POST | `/api/playback/context` | Switch context and rebuild the queue |
| POST | `/api/playback/play` | Start playback (track + optional context) |
| POST | `/api/playback/next` | The next track for the active context |
| GET/POST | `/api/playback/queue` | Read / add to the queue |
| POST | `/api/playback/queue/refill` | Top the automatic queue up |
| PATCH | `/api/playback/queue` | Reorder the queue (`ids`) |
| DELETE | `/api/playback/queue/:songId` | Remove a queued song |
| GET | `/api/playback/history` | Recently played + resume position |
| POST | `/api/playback/progress` | Report listening progress |
| GET/POST | `/api/playlists` | List / create playlists |
| PATCH/DELETE | `/api/playlists/:id` | Rename / delete |
| POST | `/api/playlists/:id/tracks` | Add a song |
| PATCH | `/api/playlists/:id/tracks` | Reorder the tracks (`ids`) |
| PUT | `/api/playlists/:id/tracks/:trackId` | Replace a song |
| DELETE | `/api/playlists/:id/tracks/:trackId` | Remove a song |
| GET | `/api/playlists/:id/share` | Share link for a playlist |
| GET | `/api/share/:id` | Read-only shared playlist |
| POST | `/api/playlists/generate` | Generate a playlist from a prompt |
| POST | `/api/playlists/:id/regenerate` | Another take on the same prompt |
| POST | `/api/playlists/:id/feedback` | Rate a generated playlist |
| GET | `/api/playlists/discover` | Artists / genres from your history |

---

## Layout

```
server/src
├── index.ts       Express app + REST routes + static hosting
├── audius.ts      Audius API client (search, trending, tracks, stream URLs)
├── providers/     One adapter per music catalogue
│   ├── types.ts       The provider interface + id scoping
│   ├── audius.ts      Full-length tracks
│   ├── itunes.ts      iTunes Search API (storefronts, artwork, 30s previews)
│   ├── deezer.ts      Deezer (ISRC, 30s previews)
│   ├── spotify.ts     Optional — audio features give a real BPM and key
│   └── index.ts       The registry and the fan-out
├── moods.ts       Mood taxonomy + scoring + detection
├── catalog.ts     Per-mood catalogue pools, caching, queue picking
├── requests.ts    Natural-language prompt understanding
├── generator.ts   AI playlist retrieval, ranking, ordering, validation
├── trending.ts    Language-aware trending shelves
├── playlists.ts   Playlist CRUD + share (JSON persistence)
├── playback/
│   ├── context.ts     Playback context model + queue item helpers
│   ├── engine.ts      Next-song selection (manual → repeat → context)
│   ├── recommender.ts Hybrid radio ranking
│   ├── service.ts     Context -> queue building, next track, refill
│   └── state.ts       Shared queue, player state, history (JSON persistence)
└── search/
    ├── index.ts       Local catalogue index (exact/prefix/partial/fuzzy)
    ├── normalize.ts   Query normalisation + trigram similarity
    ├── ranking.ts     Relevance scoring (popularity = tie-breaker only)
    ├── pipeline.ts    Search pipeline: index, provider, fallback, dedupe, pages
    └── diagnostics.ts Structured search events + counters

server/test
├── queue-engine.test.ts  Playlist / radio / mood / manual / shuffle / repeat
├── search.test.ts        Known-query regressions, ranking, dedupe, fallback
├── providers.test.ts     The catalogue adapters and the fan-out
├── playback-context.test.ts  The playback context model
└── playback-state.test.ts    Queue entries, persistence, history

web/src
├── App.tsx        Layout + wiring
├── hooks/usePlayer.ts     Audio element, context, queue, shuffle/repeat, sync, history
├── hooks/usePlaylists.ts  Playlist CRUD against the API
├── lib/api.ts     Typed API client
├── lib/audio.ts   Playback failure classification (autoplay / source / network)
├── components/    Sidebar, TopBar, RadioView, SearchView, PlaylistView,
│                  TrendingView, HistoryView, QueuePanel, PlayerBar, TrackRow,
│                  TrackCard, TrackArt, AddToPlaylistMenu, AiPlaylistDialog,
│                  ShareView
└── styles.css     Dark theme with mood-driven CSS variables
```
