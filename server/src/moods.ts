import type { MoodAnalysis, MoodDef, MoodScore, Track } from './types.js';

export const MOODS: MoodDef[] = [
  {
    id: 'romantic',
    label: 'Romantic',
    emoji: '💘',
    description: 'Love songs, slow dances and heartbreak in bloom',
    color: '#ff4d8d',
    color2: '#ff9a6c',
    keywords: [
      'love', 'romantic', 'romance', 'lover', 'kiss', 'tender', 'sensual', 'intimate',
      'devotion', 'sweetheart', 'darling', 'affection', 'heart', 'valentine',
    ],
    genres: ['Pop', 'R&B/Soul', 'Soul/R&B', 'Acoustic', 'Jazz', 'Ballad', 'Singer/Songwriter', 'Latin'],
    queries: ['romantic love song', 'love song', 'romantic', 'slow love ballad', 'falling in love'],
  },
  {
    id: 'sad',
    label: 'Sad',
    emoji: '😢',
    description: 'Heartbreak, longing and rainy windows',
    color: '#4d7cff',
    color2: '#7c5cff',
    keywords: [
      'sad', 'melancholy', 'melancholic', 'sorrow', 'heartbreak', 'heartbroken', 'lonely',
      'alone', 'crying', 'cry', 'tears', 'blue', 'broken', 'goodbye', 'grief', 'farewell',
    ],
    genres: ['Pop', 'Singer/Songwriter', 'Ballad', 'Rock', 'Indie Pop', 'Folk', 'Acoustic'],
    queries: ['sad song', 'heartbreak', 'melancholy song', 'lonely', 'crying'],
  },
  {
    id: 'emotional',
    label: 'Emotional',
    emoji: '🥺',
    description: 'Deep feelings, soulful vocals and goosebumps',
    color: '#a855f7',
    color2: '#6366f1',
    keywords: [
      'emotional', 'feeling', 'feelings', 'soulful', 'deep', 'tearful', 'meaningful',
      'inspired', 'heartfelt', 'sentimental', 'moving', 'vulnerable', 'sincere',
    ],
    genres: ['R&B/Soul', 'Soul/R&B', 'Ballad', 'Singer/Songwriter', 'Jazz', 'Pop'],
    queries: ['emotional song', 'deep feelings', 'soulful song', 'heartfelt'],
  },
  {
    id: 'chill',
    label: 'Chill',
    emoji: '😌',
    description: 'Lo-fi beats, smooth grooves and zero stress',
    color: '#2dd4bf',
    color2: '#38bdf8',
    keywords: [
      'chill', 'chillhop', 'relaxed', 'relaxing', 'calm', 'peaceful', 'smooth', 'easygoing',
      'mellow', 'laid back', 'lofi', 'lounge', 'chillout', 'serene', 'soothing', 'breezy',
    ],
    genres: ['Electronic', 'Lo-Fi', 'Ambient', 'Chill', 'Jazz', 'Hip-Hop', 'R&B/Soul', 'Downtempo'],
    queries: ['chill music', 'chillhop', 'lofi beat', 'relaxing music', 'smooth groove'],
    bpmRange: { min: 60, max: 108 },
  },
  {
    id: 'happy',
    label: 'Happy',
    emoji: '☀️',
    description: 'Sunny, feel-good music that lifts the room',
    color: '#fbbf24',
    color2: '#fb7185',
    keywords: [
      'happy', 'joyful', 'feel good', 'feelgood', 'cheerful', 'sunny', 'uplifting',
      'positive', 'smile', 'blissful', 'funk', 'groovy', 'playful',
    ],
    genres: ['Pop', 'Funk', 'Dance', 'Electronic', 'Disco', 'Indie Pop', 'Soul/R&B'],
    queries: ['happy song', 'feel good music', 'sunny day song', 'upbeat pop'],
    bpmRange: { min: 92, max: 145 },
  },
  {
    id: 'energetic',
    label: 'Energetic',
    emoji: '⚡',
    description: 'High tempo anthems built to move you',
    color: '#f97316',
    color2: '#ef4444',
    keywords: [
      'energetic', 'powerful', 'hype', 'intense', 'driving', 'adrenaline', 'workout',
      'pump', 'aggressive', 'epic', 'heroic', 'motivational', 'bold', 'fierce',
    ],
    genres: ['Rock', 'Metal', 'Drum & Bass', 'Electronic', 'Punk', 'EDM', 'Dubstep'],
    queries: ['energetic song', 'workout music', 'hype track', 'powerful anthem'],
    bpmRange: { min: 118, max: 185 },
  },
  {
    id: 'party',
    label: 'Party',
    emoji: '🎉',
    description: 'Dance floors, big drops and neon lights',
    color: '#a3e635',
    color2: '#22d3ee',
    keywords: [
      'party', 'dance', 'club', 'edm', 'rave', 'festival', 'clubbing', 'disco',
      'house', 'banger', 'groove', 'booty', 'club mix', 'dancefloor',
    ],
    genres: ['Electronic', 'Dance', 'EDM', 'House', 'Techno', 'Trance', 'Reggae', 'Dancehall', 'Drum & Bass', 'Dub'],
    queries: ['party song', 'dance music', 'club banger', 'edm track', 'party mix'],
    bpmRange: { min: 112, max: 150 },
  },
  {
    id: 'focus',
    label: 'Focus',
    emoji: '🧠',
    description: 'Steady, clean sound for deep work',
    color: '#38bdf8',
    color2: '#818cf8',
    keywords: [
      'focus', 'study', 'concentration', 'deep focus', 'background', 'work', 'homework',
      'calm study', 'reading', 'productive', 'quiet',
    ],
    genres: ['Ambient', 'Electronic', 'Lo-Fi', 'Classical', 'Downtempo', 'New Age', 'Minimalism'],
    queries: ['deep focus music', 'study music', 'lofi beats to study', 'background music for working'],
    bpmRange: { min: 70, max: 110 },
  },
  {
    id: 'dark',
    label: 'Dark',
    emoji: '🖤',
    description: 'Brooding, cinematic and a little unsettling',
    color: '#a21caf',
    color2: '#1e1b4b',
    keywords: [
      'dark', 'mysterious', 'gothic', 'ominous', 'brooding', 'sinister', 'shadowy',
      'evil', 'haunting', 'creepy', 'noir', 'grim',
    ],
    genres: ['Dark Ambient', 'Industrial', 'Metal', 'Techno', 'Trance', 'Horror', 'Dubstep'],
    queries: ['dark ambient', 'mysterious song', 'gothic music', 'ominous track'],
  },
  {
    id: 'dreamy',
    label: 'Dreamy',
    emoji: '🌙',
    description: 'Weightless, floating tracks for late nights',
    color: '#c084fc',
    color2: '#67e8f9',
    keywords: [
      'dreamy', 'ethereal', 'spacey', 'floaty', 'psychedelic', 'vaporwave', 'shoegaze',
      'hypnotic', 'meditative', 'floating', 'weightless',
    ],
    genres: ['Ambient', 'Dream Pop', 'Shoegaze', 'Electronic', 'Psychedelic', 'Trip-Hop', 'New Age'],
    queries: ['dreamy music', 'ethereal song', 'ambient dreams', 'trip hop'],
  },
];

export const MOOD_BY_ID = new Map(MOODS.map((m) => [m.id, m]));

const GENRE_FALLBACK: Record<string, string> = {
  techno: 'party',
  house: 'party',
  dance: 'party',
  edm: 'party',
  'drum & bass': 'energetic',
  dubstep: 'energetic',
  metal: 'energetic',
  punk: 'energetic',
  rock: 'energetic',
  'r&b/soul': 'emotional',
  soul: 'emotional',
  jazz: 'chill',
  'lo-fi': 'chill',
  chill: 'chill',
  downtempo: 'chill',
  ambient: 'dreamy',
  classical: 'focus',
  'new age': 'focus',
  minimalism: 'focus',
  pop: 'happy',
  funk: 'happy',
  disco: 'party',
  reggae: 'chill',
  trance: 'dreamy',
  'indie pop': 'romantic',
  folk: 'sad',
  acoustic: 'sad',
  'singer/songwriter': 'emotional',
  hiphop: 'chill',
  'hip-hop': 'chill',
};

function norm(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9\s&'/.-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function containsWord(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return new RegExp(`(^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(
    haystack,
  );
}

/**
 * The mood a genre points at when a track carries no mood tag of its own.
 * Big catalogues such as iTunes publish a genre but no mood, and this is what
 * keeps those tracks part of the mood engine.
 */
export function genreFallbackMood(track: Track): string | null {
  const genreKey = norm(track.genre);
  return GENRE_FALLBACK[genreKey] ?? null;
}

export function scoreAgainstMood(
  track: Track,
  mood: MoodDef,
  options?: { popularity?: boolean },
): { score: number; hits: string[] } {
  let score = 0;
  const hits: string[] = [];

  const moodText = norm(track.mood);
  const genreText = norm(track.genre);
  const tagTexts = track.tags.map(norm).filter(Boolean);
  const titleText = norm(track.title);

  for (const kw of mood.keywords) {
    const k = norm(kw);
    if (moodText === k) {
      score += 7;
      hits.push(`mood tag "${track.mood}"`);
    } else if (containsWord(moodText, k)) {
      score += 4;
      hits.push(`mood tag "${track.mood}"`);
    }
    if (tagTexts.some((t) => t === k)) {
      score += 3;
      hits.push(`tag "${kw}"`);
    } else if (tagTexts.some((t) => containsWord(t, k))) {
      score += 1.5;
      hits.push(`tag "${kw}"`);
    }
    if (containsWord(titleText, k)) {
      score += 1.5;
      hits.push(`title "${kw}"`);
    }
  }

  for (const g of mood.genres) {
    const gg = norm(g);
    if (!gg || !genreText) continue;
    if (genreText === gg) {
      score += 4;
      hits.push(`genre ${g}`);
    } else if (containsWord(genreText, gg) || (genreText.length > 3 && gg.includes(genreText))) {
      score += 2.5;
      hits.push(`genre ${g}`);
    }
  }

  if (mood.bpmRange && track.bpm) {
    const { min, max } = mood.bpmRange;
    if (track.bpm >= min && track.bpm <= max) {
      score += 1.5;
      hits.push(`${track.bpm} BPM fits`);
    } else {
      const distance = track.bpm < min ? min - track.bpm : track.bpm - max;
      score += Math.max(0, 1 - distance / 70);
    }
  }

  // Popularity is only ever a tie-breaker. It can be switched off when the
  // score is used as a hard constraint (mood filtering) instead of a ranking.
  if (options?.popularity !== false) {
    score += Math.min(1, Math.log10(1 + track.playCount) / 6);
  }

  return { score, hits };
}

export function analyzeTrack(track: Track): MoodAnalysis {
  const scored = MOODS.map((mood) => {
    const { score, hits } = scoreAgainstMood(track, mood);
    return { mood, score, hits };
  }).sort((a, b) => b.score - a.score);

  const total = scored.reduce((sum, s) => sum + s.score, 0);
  const scores: MoodScore[] = scored.map((s) => ({
    moodId: s.mood.id,
    label: s.mood.label,
    score: Number(s.score.toFixed(2)),
    share: total > 0 ? Number((s.score / total).toFixed(3)) : 0,
    hits: s.hits.slice(0, 4),
  }));

  const best = scored[0];
  let chosen = best;
  let confidence = total > 0 ? best.score / total : 0;

  if (best.score < 2) {
    const genreKey = norm(track.genre);
    const fallbackId = GENRE_FALLBACK[genreKey];
    const fallback = fallbackId ? MOOD_BY_ID.get(fallbackId) : undefined;
    if (fallback) {
      chosen = scored.find((s) => s.mood.id === fallback.id) ?? best;
      confidence = Math.max(confidence, 0.34);
    }
  }

  const evidence = Array.from(new Set(chosen.hits)).slice(0, 4);

  return {
    moodId: chosen.mood.id,
    label: chosen.mood.label,
    emoji: chosen.mood.emoji,
    color: chosen.mood.color,
    color2: chosen.mood.color2,
    confidence: Number(confidence.toFixed(2)),
    scores: scores.filter((s) => s.score > 0).slice(0, 5),
    evidence,
  };
}
