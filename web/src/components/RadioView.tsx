import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { TrackCard } from './TrackCard';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Mood, MoodAnalysis, Track } from '../lib/types';

interface Props {
  moods: Mood[];
  moodId: string | null;
  analysis: MoodAnalysis | null;
  current: Track | null;
  playlists: PlaylistsApi;
  onSelectMood: (id: string) => void;
  onPlayMood: (id: string) => void;
  onPlayTrack: (track: Track) => void;
  onQueue: (track: Track) => void;
}

export function RadioView({
  moods,
  moodId,
  analysis,
  current,
  playlists,
  onSelectMood,
  onPlayMood,
  onPlayTrack,
  onQueue,
}: Props) {
  const [suggestions, setSuggestions] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);

  const activeMood = moods.find((m) => m.id === moodId) ?? moods[0];

  useEffect(() => {
    if (!activeMood) return;
    let cancelled = false;
    setLoading(true);
    api
      .suggestions(activeMood.id, 12, current ? [current.id] : [])
      .then(({ tracks }) => {
        if (!cancelled) setSuggestions(tracks);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeMood, current]);

  if (!activeMood) return null;

  return (
    <div className="radio-view">
      <section
        className="mood-hero"
        style={{ ['--mood' as string]: activeMood.color, ['--mood2' as string]: activeMood.color2 }}
      >
        <div className="mood-hero-copy">
          <span className="mood-hero-kicker">Your mood station</span>
          <h1>
            <span className="mood-hero-emoji">{activeMood.emoji}</span> {activeMood.label}
          </h1>
          <p>{activeMood.description}</p>
          {analysis?.evidence.length ? (
            <p className="mood-hero-evidence">
              {analysis.evidence.slice(0, 3).join(' • ')}
            </p>
          ) : null}
          <div className="mood-hero-actions">
            <button className="primary" onClick={() => onPlayMood(activeMood.id)}>
              ▶ Play this mood
            </button>
            <span className="mood-hero-hint">Three more songs follow automatically</span>
          </div>
        </div>
        <div className="mood-hero-art" aria-hidden>
          {activeMood.emoji}
        </div>
      </section>

      <section className="block">
        <h2 className="block-title">Mood stations</h2>
        <div className="mood-grid">
          {moods.map((mood) => (
            <button
              key={mood.id}
              className={`mood-tile${mood.id === activeMood.id ? ' is-active' : ''}`}
              style={{ ['--mood' as string]: mood.color, ['--mood2' as string]: mood.color2 }}
              onClick={() => onSelectMood(mood.id)}
            >
              <span className="mood-tile-emoji">{mood.emoji}</span>
              <span className="mood-tile-label">{mood.label}</span>
              <span className="mood-tile-desc">{mood.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="block">
        <div className="block-heading">
          <h2 className="block-title">
            {activeMood.emoji} Picked for {activeMood.label.toLowerCase()}
          </h2>
          <span className="block-hint">{loading ? 'loading…' : `${suggestions.length} tracks`}</span>
        </div>
        {suggestions.length === 0 && !loading ? (
          <p className="empty-note">Nothing found for this mood yet — try another station.</p>
        ) : (
          <div className="card-grid">
            {suggestions.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                playlists={playlists}
                active={current?.id === track.id}
                onPlay={() => onPlayTrack(track)}
                onQueue={() => onQueue(track)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
