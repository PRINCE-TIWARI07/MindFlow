import { useState } from 'react';
import { TrackRow } from './TrackRow';
import { formatCount } from '../lib/format';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Playlist, Track } from '../lib/types';

interface Props {
  playlist: Playlist;
  current: Track | null;
  playlists: PlaylistsApi;
  onPlay: (track: Track) => void;
  onQueue: (track: Track) => void;
  onRemove: (trackId: string) => void;
  onPlayAll: () => void;
  onRegenerate?: () => void;
  onFeedback?: (rating: 'up' | 'down') => void;
  regenerating?: boolean;
  onMove?: (trackId: string, direction: -1 | 1) => void;
  onReplace?: (trackId: string) => void;
  onShare?: () => void;
}

export function PlaylistView({
  playlist,
  current,
  playlists,
  onPlay,
  onQueue,
  onRemove,
  onPlayAll,
  onRegenerate,
  onFeedback,
  regenerating = false,
  onMove,
  onReplace,
  onShare,
}: Props) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(playlist.name);
  const totalSeconds = playlist.tracks.reduce((sum, t) => sum + (t.duration || 0), 0);

  return (
    <div className="list-view">
      <section className="playlist-hero">
        <div className="playlist-hero-art">♫</div>
        <div className="playlist-hero-copy">
          <span className="playlist-hero-kicker">Playlist</span>
          {renaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void playlists.rename(playlist.id, name);
                setRenaming(false);
              }}
            >
              <input
                className="playlist-rename-input"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setRenaming(false)}
              />
            </form>
          ) : (
            <h1 onDoubleClick={() => setRenaming(true)} title="Double click to rename">
              {playlist.name}
            </h1>
          )}
          <p className="muted">
            {playlist.tracks.length} songs · {Math.round(totalSeconds / 60)} min
          </p>
          <div className="playlist-hero-actions">
            <button className="primary" onClick={onPlayAll} disabled={playlist.tracks.length === 0}>
              ▶ Play all
            </button>
            <button className="ghost" onClick={() => setRenaming(true)}>
              Rename
            </button>
            {onRegenerate ? (
              <button className="ghost" onClick={onRegenerate} disabled={regenerating}>
                {regenerating ? 'Regenerating…' : '↻ Regenerate'}
              </button>
            ) : null}
            {onShare ? (
              <button className="ghost" onClick={onShare}>
                ↗ Share
              </button>
            ) : null}
            {onFeedback ? (
              <div className="feedback-group">
                <button
                  className={`icon-button${playlist.feedback?.rating === 'up' ? ' is-on' : ''}`}
                  title="This playlist is good"
                  onClick={() => onFeedback('up')}
                >
                  👍
                </button>
                <button
                  className={`icon-button${playlist.feedback?.rating === 'down' ? ' is-on' : ''}`}
                  title="This playlist is not good"
                  onClick={() => onFeedback('down')}
                >
                  👎
                </button>
              </div>
            ) : null}
          </div>
          {playlist.prompt ? (
            <p className="playlist-prompt">
              <span className="suggest-title">Prompt</span> {playlist.prompt}
            </p>
          ) : null}
          {playlist.insight?.matched.length ? (
            <div className="insight-chips">
              {playlist.insight.matched.map((item) => (
                <span key={item} className="chip subtle">
                  {item}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {playlist.tracks.length === 0 ? (
        <p className="empty-note">This playlist is empty — add songs from any track with the “+” button.</p>
      ) : (
        <div className="track-list">
          {playlist.tracks.map((track, index) => (
            <TrackRow
              key={track.id}
              track={track}
              index={index}
              playlists={playlists}
              active={current?.id === track.id}
              onPlay={() => onPlay(track)}
              onQueue={() => onQueue(track)}
              onRemove={() => onRemove(track.id)}
              onMoveUp={onMove && index > 0 ? () => onMove(track.id, -1) : undefined}
              onMoveDown={onMove && index < playlist.tracks.length - 1 ? () => onMove(track.id, 1) : undefined}
              onReplace={onReplace ? () => onReplace(track.id) : undefined}
              removeLabel="Remove from playlist"
            />
          ))}
        </div>
      )}

      <p className="muted small">
        Top tracks by popularity:{' '}
        {playlist.tracks
          .slice()
          .sort((a, b) => b.playCount - a.playCount)
          .slice(0, 3)
          .map((t) => `${t.title} (${formatCount(t.playCount)})`)
          .join(' · ') || '—'}
      </p>
    </div>
  );
}
