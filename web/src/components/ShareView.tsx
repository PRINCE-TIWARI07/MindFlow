import { useEffect, useState } from 'react';
import { TrackRow } from './TrackRow';
import { api } from '../lib/api';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Track } from '../lib/types';

interface Props {
  shareId: string;
  playlists: PlaylistsApi;
  current: Track | null;
  onPlay: (track: Track) => void;
  onQueue: (track: Track) => void;
}

/** A read-only view of a shared playlist. */
export function ShareView({ shareId, playlists, current, onPlay, onQueue }: Props) {
  const [name, setName] = useState('');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getShare(shareId)
      .then(({ share }) => {
        if (cancelled) return;
        setName(share.playlist.name);
        setTracks(share.playlist.tracks);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareId]);

  if (loading) return <div className="list-view"><p className="empty-note">Loading the shared playlist…</p></div>;
  if (error) return <div className="list-view"><p className="empty-note">{error}</p></div>;

  return (
    <div className="list-view">
      <section className="playlist-hero">
        <div className="playlist-hero-art">♫</div>
        <div className="playlist-hero-copy">
          <span className="playlist-hero-kicker">Shared playlist</span>
          <h1>{name}</h1>
          <p className="muted">{tracks.length} songs</p>
          <div className="playlist-hero-actions">
            <button
              className="primary"
              disabled={tracks.length === 0}
              onClick={() => tracks[0] && onPlay(tracks[0])}
            >
              ▶ Play all
            </button>
          </div>
        </div>
      </section>

      {tracks.length === 0 ? (
        <p className="empty-note">This shared playlist is empty.</p>
      ) : (
        <div className="track-list">
          {tracks.map((track, index) => (
            <TrackRow
              key={track.id}
              track={track}
              index={index}
              playlists={playlists}
              active={current?.id === track.id}
              onPlay={() => onPlay(track)}
              onQueue={() => onQueue(track)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
