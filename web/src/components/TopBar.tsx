import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { MoodAnalysis, Track } from '../lib/types';

interface Props {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (value?: string) => void;
  onPlayTrack: (track: Track) => void;
  analysis: MoodAnalysis | null;
  moodLocked: boolean;
  autopilot: boolean;
  onToggleAutopilot: (value: boolean) => void;
}

export function TopBar({
  query,
  onQueryChange,
  onSubmit,
  onPlayTrack,
  analysis,
  moodLocked,
  autopilot,
  onToggleAutopilot,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [matches, setMatches] = useState<Track[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setSuggestions([]);
      setMatches([]);
      return;
    }
    const timer = window.setTimeout(() => {
      api
        .suggest(term)
        .then((data) => {
          setSuggestions(data.suggestions);
          setMatches(data.tracks);
          if (data.suggestions.length || data.tracks.length) setOpen(true);
        })
        .catch(() => undefined);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query]);

  const pick = (value: string) => {
    onQueryChange(value);
    onSubmit(value);
    setOpen(false);
  };

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden>
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="brand-name">
          Mood<span>Flow</span>
        </span>
      </div>

      <div className="search-wrap">
        <form
          className={`search${focused ? ' is-focused' : ''}`}
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(query);
            setOpen(false);
          }}
        >
          <span className="search-icon">⌕</span>
          <input
            ref={inputRef}
            value={query}
            placeholder="Search songs, artists, moods…   (press /)"
            onChange={(e) => onQueryChange(e.target.value)}
            onFocus={() => {
              setFocused(true);
              if (query.trim().length >= 2) setOpen(true);
            }}
            onBlur={() => window.setTimeout(() => setOpen(false), 160)}
          />
          {query ? (
            <button type="button" className="icon-button" onClick={() => onQueryChange('')}>
              ×
            </button>
          ) : null}
        </form>

        {open && (suggestions.length > 0 || matches.length > 0) ? (
          <div className="suggest-panel">
            {suggestions.length ? (
              <div className="suggest-group">
                <p className="suggest-title">Did you mean</p>
                {suggestions.map((suggestion) => (
                  <button key={suggestion} className="suggest-item" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(suggestion)}>
                    <span className="suggest-icon">⌕</span>
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : null}

            {matches.length ? (
              <div className="suggest-group">
                <p className="suggest-title">Matching tracks</p>
                {matches.map((track) => (
                  <button
                    key={track.id}
                    className="suggest-item"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onPlayTrack(track);
                      setOpen(false);
                    }}
                  >
                    <span className="suggest-icon">▶</span>
                    <span className="suggest-track">
                      <strong>{track.title}</strong>
                      <small>{track.artist}</small>
                    </span>
                    {track.mood ? <span className="chip subtle">{track.mood}</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="topbar-right">
        {analysis ? (
          <div
            className="detected-badge"
            title={analysis.evidence.join(' • ') || 'Mood detected from track metadata'}
            style={{
              ['--mood' as string]: analysis.color,
              ['--mood2' as string]: analysis.color2,
            }}
          >
            <span>{analysis.emoji}</span>
            <div>
              <strong>{analysis.label}</strong>
              <small>
                {moodLocked ? 'mood locked' : `detected · ${Math.round(analysis.confidence * 100)}%`}
              </small>
            </div>
          </div>
        ) : null}
        <label className="autopilot" title="Keep the queue following the detected mood">
          <input
            type="checkbox"
            checked={autopilot}
            onChange={(e) => onToggleAutopilot(e.target.checked)}
          />
          <span>Auto mood</span>
        </label>
      </div>
    </header>
  );
}
