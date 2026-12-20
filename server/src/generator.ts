import { isReasonableLength, searchTracks, trendingTracks } from './audius.js';
import { MOOD_BY_ID, scoreAgainstMood } from './moods.js';
import { parsePrompt, type PlaylistRequest } from './requests.js';
import { searchProviders, type MultiProviderResult } from './providers/index.js';
import type { Track } from './types.js';

export interface GenerationContext {
  /** Artists, genres and moods the user actually listens to. */
  preferences?: {
    artists: Map<string, number>;
    genres: Map<string, number>;
    moods: Map<string, number>;
  };
  /** The mood that is active right now. */
  currentMoodId?: string | null;
}

const LANGUAGE_TAGS: Record<string, string[]> = {
  bollywood: ['bollywood', 'hindi', 'hindustani'],
  hindi: ['hindi', 'bollywood'],
  bhojpuri: ['bhojpuri', 'bhojpuri song'],
  punjabi: ['punjabi'],
  tamil: ['tamil'],
  telugu: ['telugu'],
  kpop: ['kpop', 'k-pop'],
  hollywood: ['pop', 'hits'],
  latin: ['latin', 'reggaeton'],
};

function norm(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9\s&'/.-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function scoreAgainstRequest(
  track: Track,
  request: PlaylistRequest,
  context?: GenerationContext,
): { score: number; hits: string[] } {
  let score = 0;
  const hits: string[] = [];

  const moodId = request.moodId ?? context?.currentMoodId ?? null;
  if (moodId) {
    const mood = MOOD_BY_ID.get(moodId);
    if (mood) {
      const result = scoreAgainstMood(track, mood);
      score += result.score;
      hits.push(...result.hits.slice(0, 2));
      if (!request.moodId) hits.push(`your current mood (${mood.label})`);
    }
  }

  const haystacks = [
    norm(track.tags.join(' ')),
    norm(`${track.title} ${track.artist}`),
    norm(track.genre),
    norm(track.mood),
  ];

  const term = (word: string, weight: number, label: string) => {
    if (!word) return;
    if (haystacks.some((text) => text.includes(word))) {
      score += weight;
      hits.push(label);
    }
  };

  for (const language of request.languages) {
    term(language, 5, `language ${language}`);
    for (const tag of LANGUAGE_TAGS[language] ?? []) term(tag, 2.5, `tag ${tag}`);
  }
  for (const genre of request.genres) term(genre, 4.5, `genre ${genre}`);
  if (request.activity) term(request.activity, 3.5, `activity ${request.activity}`);
  for (const keyword of request.keywords) term(keyword, 1.5, `keyword ${keyword}`);

  if (request.bpmRange && track.bpm) {
    const { min, max } = request.bpmRange;
    if (track.bpm >= min && track.bpm <= max) {
      score += 2.5;
      hits.push(`${track.bpm} BPM fits`);
    } else {
      const distance = track.bpm < min ? min - track.bpm : track.bpm - max;
      score += Math.max(0, 1.5 - distance / 60);
    }
  }

  score += Math.min(1.5, Math.log10(1 + track.playCount) / 5);

  // Personalisation: the artists and genres the user actually listens to.
  const preferences = context?.preferences;
  if (preferences) {
    const artist = norm(track.artist);
    const genre = norm(track.genre);
    const artistHits = artist ? preferences.artists.get(artist) ?? 0 : 0;
    const genreHits = genre ? preferences.genres.get(genre) ?? 0 : 0;
    if (artistHits) {
      score += Math.min(3, artistHits * 0.9);
      hits.push('an artist you play');
    }
    if (genreHits) {
      score += Math.min(2, genreHits * 0.5);
      hits.push('a genre you like');
    }
  }

  return { score, hits };
}

function isValid(track: Track): boolean {
  return (
    Boolean(track.id && track.streamUrl && track.isStreamable && track.title) &&
    isReasonableLength(track)
  );
}

async function retrieve(request: PlaylistRequest, exclude: Set<string>): Promise<Track[]> {
  const jobs: Promise<Track[] | MultiProviderResult>[] = [];

  // The first two queries go to every catalogue — that is where the coverage
  // for a playlist comes from.
  for (const query of request.queries.slice(0, 2)) {
    jobs.push(searchProviders(query, { limit: 20 }));
  }
  for (const query of request.queries.slice(2, 4)) {
    jobs.push(searchTracks({ query, limit: 20 }));
  }

  for (const language of request.languages.slice(0, 1)) {
    for (const tag of (LANGUAGE_TAGS[language] ?? []).slice(0, 1)) {
      jobs.push(searchTracks({ query: request.moodId ?? request.activity ?? language, tags: tag, limit: 20 }));
    }
  }
  jobs.push(trendingTracks(40));

  const settled = await Promise.allSettled(jobs);
  const seen = new Set<string>();
  const candidates: Track[] = [];

  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    const tracks = Array.isArray(result.value)
      ? result.value
      : (result.value as MultiProviderResult).tracks;
    for (const track of tracks) {
      if (seen.has(track.id) || exclude.has(track.id) || !isValid(track)) continue;
      seen.add(track.id);
      candidates.push(track);
    }
  }

  return candidates;
}

function diversify(scored: { track: Track; score: number }[], limit: number): Track[] {
  const picked: Track[] = [];
  const artistCount = new Map<string, number>();

  for (const entry of scored) {
    if (picked.length >= limit) break;
    const key = entry.track.artistId || entry.track.artist.toLowerCase();
    const used = artistCount.get(key) ?? 0;
    if (used >= 2) continue;
    artistCount.set(key, used + 1);
    picked.push(entry.track);
  }

  if (picked.length < limit) {
    for (const entry of scored) {
      if (picked.length >= limit) break;
      if (picked.some((track) => track.id === entry.track.id)) continue;
      picked.push(entry.track);
    }
  }

  return picked;
}

export async function generateFromPrompt(
  prompt: string,
  options?: { limit?: number; exclude?: string[]; context?: GenerationContext },
): Promise<{ request: PlaylistRequest; tracks: Track[]; reasoning: string[] }> {
  const limit = Math.min(Math.max(options?.limit ?? 12, 1), 30);
  const exclude = new Set(options?.exclude ?? []);
  const request = parsePrompt(prompt);
  const context = options?.context;

  const candidates = await retrieve(request, exclude);
  const scored = candidates
    .map((track) => ({ track, score: scoreAgainstRequest(track, request, context).score }))
    .sort((a, b) => b.score - a.score);

  let tracks = diversify(scored, limit);

  // "gradually increases" style prompts deserve an energy ramp.
  const wantsRamp = /gradual|build up|increasing|ramp|intensity|warm up/i.test(prompt);
  if (wantsRamp && request.energy !== 'low') {
    tracks = tracks
      .slice()
      .sort((a, b) => (a.bpm ?? 120) - (b.bpm ?? 120));
  }

  const reasoning = [
    ...request.matched,
    ...(context?.currentMoodId && !request.moodId
      ? [`your current mood: ${context.currentMoodId}`]
      : []),
    ...(context?.preferences?.artists.size ? ['your favourite artists'] : []),
    `retrieved ${candidates.length} catalogue candidates`,
    `kept ${tracks.length} validated tracks`,
  ];

  return { request, tracks, reasoning };
}
