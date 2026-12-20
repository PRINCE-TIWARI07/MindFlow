import cors from 'cors';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { getMoodQueue, getMoodSuggestions, warmMoodPools } from './catalog.js';
import { generateFromPrompt } from './generator.js';
import { MOODS, MOOD_BY_ID, analyzeTrack } from './moods.js';
import { buildTrack, toTrack } from './song.js';
import { getTrackFromProviders, providerCatalogue } from './providers/index.js';
import { verifyAvailability } from './playback/availability.js';
import { findFullVersion } from './playback/fullPlayback.js';
import { rateLimit } from './rateLimit.js';
import type { PlaylistRequest } from './requests.js';
import {
  addToQueue,
  changeContext,
  clearHistory,
  contextLabel,
  emptyQueue,
  getHistory,
  getState,
  nextTrack,
  recordProgress,
  refillQueue,
  removeFromQueueById,
  reorderQueueByIds,
  startPlayback,
  updateState,
} from './playback/index.js';
import {
  addTrackToPlaylist,
  buildShare,
  createGeneratedPlaylist,
  createPlaylist,
  deletePlaylist,
  getPlaylist,
  listPlaylists,
  removeTrackFromPlaylist,
  renamePlaylist,
  replacePlaylistTrack,
  reorderPlaylistTracks,
  setPlaylistFeedback,
  setPlaylistTracks,
} from './playlists.js';
import { searchCatalog } from './search/pipeline.js';
import { getSearchMetrics } from './search/diagnostics.js';
import { TRENDING_CATEGORIES, getTrending, getTrendingOverview } from './trending.js';
import {
  contextSchema,
  feedbackSchema,
  generateSchema,
  playSchema,
  playlistNameSchema,
  playlistTrackSchema,
  playlistTracksSchema,
  progressSchema,
  queueSchema,
  refillSchema,
  reorderSchema,
  stateSchema,
} from './validation.js';
import type { PlaybackContext, Track } from './types.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST = path.resolve(here, '../../web/dist');
const PORT = Number(process.env.PORT ?? 8787);

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const api = express.Router();

// A single user never comes close to this, but a runaway loop or a hostile
// page is stopped before it can burn catalogue quota. It is mounted once, at
// the app level, because the same router is exposed at `/api` and `/api/v1`.
const apiLimiter = rateLimit({
  max: Number(process.env.MOODFLOW_RATE_LIMIT ?? 600),
  windowMs: Number(process.env.MOODFLOW_RATE_WINDOW_MS ?? 60_000),
});

/**
 * Validate the body of a request. A malformed body is answered with a clear
 * error instead of reaching the catalogue.
 */
function validate<T extends z.ZodTypeAny>(
  schema: T,
  req: express.Request,
  res: express.Response,
): z.infer<T> | null {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    res.status(400).json({
      error: 'Invalid request body',
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return null;
  }
  return result.data;
}

function deriveName(request: PlaylistRequest, _tracks: Track[]): string {
  const parts: string[] = [];
  const cap = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
  if (request.activity) parts.push(cap(request.activity));
  if (request.moodId) parts.push(cap(request.moodId));
  if (!parts.length && request.languages.length) parts.push(cap(request.languages[0]));
  if (!parts.length && request.genres.length) parts.push(cap(request.genres[0]));
  if (!parts.length) parts.push('Mood');
  return `${parts.join(' ')} mix`;
}

/** A track can only be queued when its audio source is actually usable. */
function isEntitled(track: Track): boolean {
  if (!track?.id || !track.title) return false;
  if (!track.streamUrl) return false;
  if (track.isStreamable === false) return false;
  if (track.duration && (track.duration < 5 || track.duration > 7200)) return false;
  return true;
}

/**
 * Personalisation for the playlist generator: the artists, genres and moods
 * the user listens to, plus the mood that is active right now.
 */
async function buildGenerationContext() {
  const [history, state] = await Promise.all([getHistory(60), getState()]);
  const artists = new Map<string, number>();
  const genres = new Map<string, number>();
  const moods = new Map<string, number>();

  for (const entry of history) {
    const artist = entry.track.artist.toLowerCase();
    artists.set(artist, (artists.get(artist) ?? 0) + 1);
    const genre = entry.track.genre?.toLowerCase();
    if (genre) genres.set(genre, (genres.get(genre) ?? 0) + 1);
    const mood = entry.track.mood?.toLowerCase();
    if (mood) moods.set(mood, (moods.get(mood) ?? 0) + 1);
  }

  return {
    preferences: { artists, genres, moods },
    currentMoodId: state.context?.type === 'mood' ? state.context.mood : null,
  };
}

api.get('/moods', (_req, res) => {
  res.json(
    MOODS.map((m) => ({
      id: m.id,
      label: m.label,
      emoji: m.emoji,
      description: m.description,
      color: m.color,
      color2: m.color2,
    })),
  );
});

/** Which music catalogues the app can reach right now. */
api.get('/providers', (_req, res) => {
  res.json({ providers: providerCatalogue() });
});

// ---------------------------------------------------------------------------
// Search — the full pipeline: local index, primary provider, fallback
// provider, dedupe, relevance ranking, pagination.
// ---------------------------------------------------------------------------

api.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (!q) return res.json({ tracks: [], suggestions: [] });
  const limit = Math.min(Math.max(Number(req.query.limit ?? 25), 1), 50);
  const cursor = req.query.cursor ? String(req.query.cursor) : undefined;
  try {
    const outcome = await searchCatalog(q, { limit, cursor });
    res.json({
      tracks: outcome.tracks,
      suggestions: outcome.suggestions,
      pagination: {
        limit: outcome.diagnostics.limit,
        hasMore: outcome.diagnostics.hasMore,
        nextCursor: outcome.nextCursor ?? null,
      },
      diagnostics: outcome.diagnostics,
    });
  } catch (err) {
    res.status(502).json({ error: `Search failed: ${(err as Error).message}` });
  }
});

api.get('/search/suggest', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) return res.json({ suggestions: [], tracks: [] });
  try {
    const outcome = await searchCatalog(q, { limit: 12 });
    res.json({
      suggestions: outcome.suggestions.slice(0, 8),
      tracks: outcome.tracks.slice(0, 6),
    });
  } catch (err) {
    res.status(502).json({ error: `Suggestions failed: ${(err as Error).message}` });
  }
});

api.get('/search/metrics', (_req, res) => {
  res.json({ metrics: getSearchMetrics() });
});

/**
 * The normalized song model for one track.
 */
api.get('/songs/:id', async (req, res) => {
  try {
    // The id says which catalogue the track came from.
    const track = await getTrackFromProviders(req.params.id);
    if (!track) return res.status(404).json({ error: 'Song not found in the catalogue' });
    res.json({ song: track, analysis: analyzeTrack(track) });
  } catch (err) {
    res.status(502).json({ error: `Song lookup failed: ${(err as Error).message}` });
  }
});

/**
 * Whether the audio of a track can really be played, and at what quality.
 * The answer is verified against the source, never assumed.
 */
api.get('/songs/:id/availability', async (req, res) => {
  try {
    const track = await getTrackFromProviders(req.params.id);
    if (!track) return res.status(404).json({ error: 'Song not found in the catalogue' });
    const availability = await verifyAvailability(track);
    res.json({ availability });
  } catch (err) {
    res.status(502).json({ error: `Availability check failed: ${(err as Error).message}` });
  }
});

/**
 * The complete recording of a track, when the catalogue has one. Preview-only
 * tracks are never faked — either a real full track is found, or there is
 * none.
 */
api.get('/songs/:id/full-version', async (req, res) => {
  try {
    const track = await getTrackFromProviders(req.params.id);
    if (!track) return res.status(404).json({ error: 'Song not found in the catalogue' });
    const full = await findFullVersion(track);
    res.json({ song: full, available: Boolean(full) });
  } catch (err) {
    res.status(502).json({ error: `Full version lookup failed: ${(err as Error).message}` });
  }
});

api.get('/tracks/:id', async (req, res) => {
  try {
    // The id says which catalogue the track came from.
    const track = await getTrackFromProviders(req.params.id);
    if (!track) return res.status(404).json({ error: 'Track not found' });
    res.json({ track, analysis: analyzeTrack(track) });
  } catch (err) {
    res.status(502).json({ error: `Track lookup failed: ${(err as Error).message}` });
  }
});

api.post('/analyze', (req, res) => {
  const body = req.body ?? {};
  const track = buildTrack({
    id: String(body.id ?? ''),
    provider: String(body.provider ?? 'audius'),
    providerTrackId: String(body.providerTrackId ?? body.id ?? ''),
    title: String(body.title ?? ''),
    artist: String(body.artist ?? ''),
    artists: Array.isArray(body.artists) ? body.artists : undefined,
    artistHandle: String(body.artistHandle ?? ''),
    artistId: String(body.artistId ?? ''),
    album: body.album ?? null,
    artwork: body.artwork ?? null,
    artworkMirrors: Array.isArray(body.artworkMirrors) ? body.artworkMirrors : [],
    durationSeconds: Number(body.duration ?? 0),
    bpm: body.bpm ?? null,
    musicalKey: body.musicalKey ?? null,
    genre: body.genre ?? null,
    mood: body.mood ?? null,
    tags: Array.isArray(body.tags) ? body.tags : [],
    playCount: Number(body.playCount ?? 0),
    favoriteCount: Number(body.favoriteCount ?? 0),
    releaseDate: body.releaseDate ?? null,
    permalink: body.permalink ?? null,
    license: body.license ?? null,
    explicit: Boolean(body.explicit),
    fullStreamUrl: String(body.streamUrl ?? '') || null,
    previewUrl: body.previewUrl ?? null,
    externalUrl: body.externalUrl ?? null,
    isrc: body.isrc ?? null,
  });
  res.json({ analysis: analyzeTrack(track) });
});

api.get('/moods/:moodId/queue', async (req, res) => {
  const moodId = req.params.moodId;
  if (!MOOD_BY_ID.has(moodId)) return res.status(404).json({ error: 'Unknown mood' });
  const count = Math.min(Math.max(Number(req.query.count ?? 3), 1), 25);
  const exclude = String(req.query.exclude ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  try {
    const tracks = await getMoodQueue(moodId, count, exclude);
    res.json({ moodId, tracks });
  } catch (err) {
    res.status(502).json({ error: `Queue failed: ${(err as Error).message}` });
  }
});

api.get('/moods/:moodId/suggestions', async (req, res) => {
  const moodId = req.params.moodId;
  if (!MOOD_BY_ID.has(moodId)) return res.status(404).json({ error: 'Unknown mood' });
  const limit = Math.min(Math.max(Number(req.query.limit ?? 12), 1), 50);
  const exclude = String(req.query.exclude ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  try {
    const tracks = await getMoodSuggestions(moodId, limit, exclude);
    res.json({ moodId, tracks });
  } catch (err) {
    res.status(502).json({ error: `Suggestions failed: ${(err as Error).message}` });
  }
});

api.get('/playlists', async (_req, res) => {
  res.json({ playlists: await listPlaylists() });
});

api.post('/playlists', async (req, res) => {
  const body = validate(playlistNameSchema, req, res);
  if (!body) return;
  const playlist = await createPlaylist(body.name);
  res.status(201).json({ playlist });
});

api.patch('/playlists/:id', async (req, res) => {
  const body = validate(playlistNameSchema, req, res);
  if (!body) return;
  const playlist = await renamePlaylist(req.params.id, body.name);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  res.json({ playlist });
});

api.delete('/playlists/:id', async (req, res) => {
  const removed = await deletePlaylist(req.params.id);
  if (!removed) return res.status(404).json({ error: 'Playlist not found' });
  res.json({ ok: true });
});

api.post('/playlists/:id/tracks', async (req, res) => {
  const body = validate(playlistTrackSchema, req, res);
  if (!body) return;
  const track = toTrack(body.track);
  if (!isEntitled(track)) return res.status(403).json({ error: 'That track cannot be played' });
  const playlist = await addTrackToPlaylist(req.params.id, track);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  res.status(201).json({ playlist });
});

api.delete('/playlists/:id/tracks/:trackId', async (req, res) => {
  const playlist = await removeTrackFromPlaylist(req.params.id, req.params.trackId);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  res.json({ playlist });
});

/** Reorder the tracks of a playlist. */
api.patch('/playlists/:id/tracks', async (req, res) => {
  const body = validate(playlistTracksSchema, req, res);
  if (!body) return;
  const playlist = await reorderPlaylistTracks(req.params.id, body.ids);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  res.json({ playlist });
});

/** Replace one track of a playlist with another track. */
api.put('/playlists/:id/tracks/:trackId', async (req, res) => {
  const body = validate(playlistTrackSchema, req, res);
  if (!body) return;
  const track = toTrack(body.track);
  if (!isEntitled(track)) return res.status(403).json({ error: 'That track cannot be played' });
  const playlist = await replacePlaylistTrack(req.params.id, req.params.trackId, track);
  if (!playlist) return res.status(404).json({ error: 'Track not found in playlist' });
  res.json({ playlist });
});

/**
 * Artists and genres from the listening history. This route has to be
 * registered before `/playlists/:id`, otherwise "discover" is read as an id.
 */
api.get('/playlists/discover', async (_req, res) => {
  const history = await getHistory(60);
  const artistCounts = new Map<string, { name: string; count: number }>();
  const genreCounts = new Map<string, number>();

  for (const entry of history) {
    const artist = entry.track.artist;
    const current = artistCounts.get(artist);
    artistCounts.set(artist, { name: artist, count: (current?.count ?? 0) + 1 });
    if (entry.track.genre) {
      genreCounts.set(entry.track.genre, (genreCounts.get(entry.track.genre) ?? 0) + 1);
    }
  }

  res.json({
    artists: Array.from(artistCounts.values()).sort((a, b) => b.count - a.count).slice(0, 10),
    genres: Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([genre, count]) => ({ genre, count })),
  });
});

api.get('/playlists/:id', async (req, res) => {
  const playlist = await getPlaylist(req.params.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  res.json({ playlist });
});

/** A shareable, read-only link to a playlist. */
api.get('/playlists/:id/share', async (req, res) => {
  const playlist = await getPlaylist(req.params.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  const origin = String(req.query.origin ?? `${req.protocol}://${req.get('host') ?? ''}`);
  res.json({ share: buildShare(playlist, origin) });
});

api.get('/share/:id', async (req, res) => {
  const playlist = await getPlaylist(req.params.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  res.json({ share: buildShare(playlist) });
});

// ---------------------------------------------------------------------------
// v1 — search suggestions, trending, playback state, AI playlist generation
// ---------------------------------------------------------------------------

api.get('/trending/categories', (_req, res) => {
  res.json({
    categories: TRENDING_CATEGORIES.map((c) => ({
      id: c.id,
      label: c.label,
      emoji: c.emoji,
    })),
  });
});

api.get('/trending', async (req, res) => {
  const category = String(req.query.category ?? 'bollywood');
  const limit = Math.min(Math.max(Number(req.query.limit ?? 8), 1), 25);
  try {
    const tracks = await getTrending(category, limit);
    res.json({ category, tracks });
  } catch (err) {
    res.status(502).json({ error: `Trending failed: ${(err as Error).message}` });
  }
});

api.get('/trending/overview', async (_req, res) => {
  try {
    res.json({ overview: await getTrendingOverview(6) });
  } catch (err) {
    res.status(502).json({ error: `Trending failed: ${(err as Error).message}` });
  }
});

api.get('/playback/state', async (_req, res) => {
  const state = await getState();
  res.json({
    state: {
      ...state,
      contextLabel: contextLabel(state.context),
    },
  });
});

api.put('/playback/state', async (req, res) => {
  const parsed = validate(stateSchema, req, res);
  if (!parsed) return;
  const body = parsed as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (typeof body.repeat === 'string') patch.repeat = body.repeat;
  if (typeof body.shuffle === 'boolean') patch.shuffle = body.shuffle;
  if (typeof body.currentId === 'string' || body.currentId === null) patch.currentId = body.currentId;
  if (typeof body.position === 'number') patch.position = body.position;
  if (typeof body.volume === 'number') patch.volume = body.volume;
  const state = await updateState(patch);
  res.json({ state: { ...state, contextLabel: contextLabel(state.context) } });
});

/** The active playback context. */
api.get('/playback/context', async (_req, res) => {
  const state = await getState();
  res.json({ context: state.context, label: contextLabel(state.context) });
});

/**
 * Switch the playback context. The queue is rebuilt around the new context
 * and the manual entries the user added are kept.
 */
api.post('/playback/context', async (req, res) => {
  const body = validate(contextSchema, req, res);
  if (!body) return;
  const input = body.context as Partial<PlaybackContext>;
  try {
    const { state, context } = await changeContext(input, {
      keepManual: body.keepManual !== false,
    });
    res.json({ state: { ...state, contextLabel: contextLabel(context) }, context });
  } catch (err) {
    res.status(502).json({ error: `Could not switch context: ${(err as Error).message}` });
  }
});

/**
 * Start playback for a track. The optional context decides whether the queue
 * is built from a playlist, as a radio station or around a mood.
 */
api.post('/playback/play', async (req, res) => {
  const body = validate(playSchema, req, res);
  if (!body) return;
  const track = body.track as Track | undefined;
  const trackId = body.trackId ? String(body.trackId) : undefined;

  if (track && !isEntitled(track)) {
    return res.status(403).json({ error: 'That track cannot be played' });
  }

  try {
    const result = await startPlayback({
      track,
      trackId,
      context: body.context ?? null,
      keepManual: Boolean(body.keepManual),
    });
    if (!result.track) return res.status(404).json({ error: 'Track not found' });
    res.json({
      state: { ...result.state, contextLabel: contextLabel(result.context) },
      track: result.track,
      context: result.context,
    });
  } catch (err) {
    res.status(502).json({ error: `Could not start playback: ${(err as Error).message}` });
  }
});

/** The next track for the active context. */
api.post('/playback/next', async (_req, res) => {
  try {
    const result = await nextTrack();
    res.json({
      state: { ...result.state, contextLabel: contextLabel(result.state.context) },
      track: result.track,
      reason: result.reason,
      stopped: result.stopped,
    });
  } catch (err) {
    res.status(502).json({ error: `Could not find the next track: ${(err as Error).message}` });
  }
});

/** Top the automatic queue up without touching the manual entries. */
api.post('/playback/queue/refill', async (req, res) => {
  const body = validate(refillSchema, req, res);
  if (!body) return;
  const size = body.size ?? 5;
  try {
    const state = await refillQueue(size);
    res.json({ state: { ...state, contextLabel: contextLabel(state.context) } });
  } catch (err) {
    res.status(502).json({ error: `Could not refill the queue: ${(err as Error).message}` });
  }
});

api.get('/playback/queue', async (_req, res) => {
  res.json({ queue: (await getState()).queue });
});

api.post('/playback/queue', async (req, res) => {
  const body = validate(queueSchema, req, res);
  if (!body) return;
  const raw = body.tracks ?? (body.track ? [body.track] : []);
  const tracks: Track[] = raw.map((item) => toTrack(item));
  if (!tracks.length) return res.status(400).json({ error: 'A track is required' });
  const blocked = tracks.filter((track) => !isEntitled(track));
  if (blocked.length) {
    return res.status(403).json({ error: `Cannot play "${blocked[0].title}"` });
  }
  const position = body.position === 'next' ? 'next' : 'last';
  const state = await addToQueue(tracks, { position });
  res.json({ state: { ...state, contextLabel: contextLabel(state.context) } });
});

api.patch('/playback/queue', async (req, res) => {
  const body = validate(reorderSchema, req, res);
  if (!body) return;
  const state = await reorderQueueByIds(body.ids);
  res.json({ state: { ...state, contextLabel: contextLabel(state.context) } });
});

api.delete('/playback/queue/:songId', async (req, res) => {
  const state = await removeFromQueueById(req.params.songId);
  res.json({ state: { ...state, contextLabel: contextLabel(state.context) } });
});

api.delete('/playback/queue', async (_req, res) => {
  const state = await emptyQueue();
  res.json({ state: { ...state, contextLabel: contextLabel(state.context) } });
});

api.get('/playback/history', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit ?? 20), 1), 60);
  res.json({ history: await getHistory(limit) });
});

/** The listening history, under the name the spec uses. */
api.get('/users/me/history', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit ?? 20), 1), 60);
  res.json({ history: await getHistory(limit) });
});

api.post('/playback/progress', async (req, res) => {
  const body = validate(progressSchema, req, res);
  if (!body) return;
  const track = toTrack(body.track);
  const entry = await recordProgress(track, body.position ?? 0, body.duration ?? 0);
  res.json({ entry });
});

api.delete('/playback/history', async (_req, res) => {
  await clearHistory();
  res.json({ ok: true });
});

api.post('/playlists/generate', async (req, res) => {
  const body = validate(generateSchema, req, res);
  if (!body) return;
  const prompt = body.prompt.trim();
  const limit = body.limit ?? 12;
  try {
    const { request: parsed, tracks, reasoning } = await generateFromPrompt(prompt, {
      limit,
      context: await buildGenerationContext(),
    });
    if (!tracks.length) {
      return res.status(422).json({ error: 'No catalogue tracks matched that prompt', request: parsed });
    }
    const name = body.name?.trim() || deriveName(parsed, tracks);
    const playlist = await createGeneratedPlaylist(name, prompt, {
      matched: parsed.matched,
      reasoning,
    }, tracks);
    res.status(201).json({ playlist, request: parsed });
  } catch (err) {
    res.status(502).json({ error: `Generation failed: ${(err as Error).message}` });
  }
});

api.post('/playlists/:id/regenerate', async (req, res) => {
  const playlist = await getPlaylist(req.params.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  const prompt = String(req.body?.prompt ?? playlist.prompt ?? '').trim();
  if (!prompt) return res.status(400).json({ error: 'This playlist has no prompt to regenerate from' });
  try {
    const { tracks, reasoning } = await generateFromPrompt(prompt, {
      limit: Math.max(playlist.tracks.length, 6),
      exclude: playlist.tracks.map((t) => t.id),
      context: await buildGenerationContext(),
    });
    if (!tracks.length) {
      return res.status(422).json({ error: 'No fresh catalogue tracks matched that prompt' });
    }
    const updated = await setPlaylistTracks(playlist.id, tracks);
    res.json({ playlist: updated, reasoning });
  } catch (err) {
    res.status(502).json({ error: `Regeneration failed: ${(err as Error).message}` });
  }
});

api.post('/playlists/:id/feedback', async (req, res) => {
  const body = validate(feedbackSchema, req, res);
  if (!body) return;
  const playlist = await setPlaylistFeedback(req.params.id, body.rating);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found' });
  res.json({ playlist });
});

app.use('/api', apiLimiter);
app.use('/api', api);
app.use('/api/v1', api);

if (existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  app.get('*', (_req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')));
}

export default app;

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`MoodFlow server listening on http://localhost:${PORT}`);
    void warmMoodPools(['romantic', 'sad', 'chill', 'energetic', 'party']);
  });
}
