/**
 * Natural-language prompt understanding for playlist generation.
 *
 * Turns a free-text request such as
 *   "a late-night coding session with soft instrumental music"
 * into a structured PlaylistRequest that the retrieval + ranking stages can use.
 *
 * The parser is deterministic on purpose: every generated playlist must be
 * reproducible and must only ever contain real catalogue tracks. If an LLM is
 * wired in later it can produce the same PlaylistRequest shape, and everything
 * downstream (retrieval, ranking, validation) stays unchanged.
 */

export type Energy = 'low' | 'mid' | 'high';

export interface PlaylistRequest {
  prompt: string;
  moodId: string | null;
  activity: string | null;
  languages: string[];
  genres: string[];
  keywords: string[];
  energy: Energy | null;
  bpmRange?: { min: number; max: number };
  queries: string[];
  matched: string[];
}

const ACTIVITY_KEYWORDS: Record<string, string[]> = {
  coding: ['coding', 'code', 'programming', 'developer', 'dev', 'debug', 'build', 'ship it'],
  study: ['study', 'studying', 'revision', 'exam', 'homework', 'reading', 'notes'],
  workout: ['workout', 'gym', 'training', 'running', 'run', 'sweat', 'fitness', 'cycling'],
  travel: ['travel', 'travelling', 'traveling', 'road trip', 'flight', 'drive', 'driving', 'car'],
  sleep: ['sleep', 'sleeping', 'bed', 'night', 'lullaby', 'dream'],
  meditation: ['meditation', 'meditate', 'mindfulness', 'yoga', 'zen', 'calm', 'relax', 'relaxing'],
  party: ['party', 'celebration', 'dance floor', 'clubbing', 'rave', 'bash'],
  cooking: ['cooking', 'cook', 'kitchen', 'baking'],
  cleaning: ['cleaning', 'chores', 'housework'],
  focus: ['focus', 'concentration', 'deep work', 'productivity'],
  date: ['date', 'date night', 'romantic dinner', 'anniversary'],
  morning: ['morning', 'wake up', 'sunrise', 'fresh start'],
};

const LANGUAGE_KEYWORDS: Record<string, string[]> = {
  bollywood: ['bollywood', 'hindi film', 'indian film'],
  hindi: ['hindi', 'hindi song', 'desi'],
  bhojpuri: ['bhojpuri', 'bhojpuri song'],
  punjabi: ['punjabi', 'punjabi song'],
  tamil: ['tamil', 'tamil song'],
  telugu: ['telugu', 'telugu song'],
  kannada: ['kannada'],
  malayalam: ['malayalam'],
  bengali: ['bengali', 'bangla'],
  marathi: ['marathi'],
  gujarati: ['gujarati'],
  urdu: ['urdu'],
  nepali: ['nepali'],
  rajasthani: ['rajasthani'],
  kpop: ['k-pop', 'kpop', 'korean pop'],
  hollywood: ['hollywood', 'english pop', 'western pop'],
  latin: ['latin', 'reggaeton', 'salsa'],
  spanish: ['spanish', 'flamenco'],
  arabic: ['arabic', 'mashup arabic'],
};

const GENRE_KEYWORDS: Record<string, string[]> = {
  lofi: ['lofi', 'lo-fi', 'lofi beats'],
  jazz: ['jazz', 'jazzy'],
  classical: ['classical', 'piano', 'orchestral', 'instrumental'],
  rock: ['rock', 'guitar'],
  metal: ['metal', 'heavy'],
  electronic: ['electronic', 'edm', 'synth', 'techno', 'house'],
  hiphop: ['hip hop', 'hip-hop', 'rap', 'trap', 'boom bap'],
  pop: ['pop', 'mainstream'],
  acoustic: ['acoustic', 'guitar', 'unplugged'],
  soul: ['soul', 'r&b', 'rnb', 'neo soul'],
  ambient: ['ambient', 'drone', 'soundscape'],
  cinematic: ['cinematic', 'soundtrack', 'score', 'trailer'],
  funk: ['funk', 'groove', 'disco'],
  reggaeton: ['reggaeton'],
  gospel: ['gospel', 'devotional', 'bhajan'],
};

const LOW_ENERGY = [
  'soft', 'gentle', 'calm', 'slow', 'relaxing', 'relaxed', 'soothing', 'quiet', 'mellow',
  'ambient', 'sleep', 'light', 'peaceful', 'lofi', 'lo-fi', 'smooth', 'easy',
];

const HIGH_ENERGY = [
  'energetic', 'fast', 'intense', 'powerful', 'upbeat', 'hype', 'pumped', 'workout',
  'driving', 'aggressive', 'party', 'loud', 'bold',
];

const MOOD_HINTS: Record<string, string[]> = {
  romantic: ['romantic', 'romance', 'love', 'lovey', 'flirty', 'crush', 'valentine'],
  sad: ['sad', 'melancholy', 'heartbreak', 'lonely', 'blue', 'cry', 'grief'],
  emotional: ['emotional', 'soulful', 'deeply', 'sentimental', 'touching'],
  chill: ['chill', 'chilled', 'laid back', 'easygoing', 'breezy'],
  happy: ['happy', 'joyful', 'feel good', 'feelgood', 'cheerful', 'upbeat', 'sunny'],
  energetic: ['energetic', 'pumped', 'hyped', 'powerful', 'workout'],
  party: ['party', 'dance', 'club', 'rave', 'clubbing'],
  focus: ['focus', 'concentration', 'study', 'deep work', 'productive'],
  dark: ['dark', 'brooding', 'mysterious', 'gothic', 'ominous'],
  dreamy: ['dreamy', 'ethereal', 'dream', 'floaty', 'spacey'],
};

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'for', 'with', 'of', 'to', 'in', 'on', 'at', 'by',
  'my', 'me', 'i', 'some', 'songs', 'song', 'music', 'playlist', 'tracks', 'track', 'mix',
  'create', 'make', 'generate', 'give', 'want', 'need', 'please', 'that', 'this', 'it',
  'is', 'are', 'be', 'as', 'from', 'into', 'when', 'then', 'them', 'their', 'all',
]);

function containsWord(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return new RegExp(`(^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(
    haystack,
  );
}

function matchKeywords(text: string, table: Record<string, string[]>): string[] {
  const hits: string[] = [];
  for (const [key, words] of Object.entries(table)) {
    if (words.some((word) => containsWord(text, word))) hits.push(key);
  }
  return hits;
}

export function parsePrompt(prompt: string): PlaylistRequest {
  const text = prompt.toLowerCase().replace(/[^\w\s&'-]/g, ' ').replace(/\s+/g, ' ').trim();
  const matched: string[] = [];

  const activities = matchKeywords(text, ACTIVITY_KEYWORDS);
  const activity = activities[0] ?? null;
  if (activity) matched.push(`activity: ${activity}`);

  const languages = matchKeywords(text, LANGUAGE_KEYWORDS);
  if (languages.length) matched.push(`language: ${languages.join(', ')}`);

  const genres = matchKeywords(text, GENRE_KEYWORDS);
  if (genres.length) matched.push(`genre: ${genres.join(', ')}`);

  let moodId: string | null = null;
  for (const [mood, words] of Object.entries(MOOD_HINTS)) {
    if (words.some((word) => containsWord(text, word))) {
      moodId = mood;
      matched.push(`mood: ${mood}`);
      break;
    }
  }

  let energy: Energy | null = null;
  if (HIGH_ENERGY.some((word) => containsWord(text, word))) {
    energy = 'high';
    matched.push('energy: high');
  } else if (LOW_ENERGY.some((word) => containsWord(text, word))) {
    energy = 'low';
    matched.push('energy: low');
  } else if (activities.length || moodId) {
    energy = 'mid';
  }

  const bpmRange =
    energy === 'low'
      ? { min: 55, max: 100 }
      : energy === 'high'
        ? { min: 118, max: 190 }
        : undefined;

  const keywords = Array.from(
    new Set(
      text
        .split(' ')
        .filter((word) => word.length > 3 && !STOP_WORDS.has(word) && !/^\d+$/.test(word)),
    ),
  ).slice(0, 8);

  const queries: string[] = [];
  if (activity) queries.push(`${activity} music`);
  if (moodId) queries.push(`${moodId} ${genres[0] ?? ''}`.trim());
  if (languages.length) queries.push(`${languages[0]} ${moodId ?? 'song'}`.trim());
  if (genres.length) queries.push(`${genres[0]} ${activity ?? moodId ?? ''}`.trim());
  queries.push(...keywords.slice(0, 3).map((keyword) => `${keyword} song`));
  if (queries.length === 0) queries.push('mixed feelings');

  return {
    prompt: prompt.trim(),
    moodId,
    activity,
    languages,
    genres,
    keywords,
    energy,
    bpmRange,
    queries: Array.from(new Set(queries)).slice(0, 5),
    matched,
  };
}
