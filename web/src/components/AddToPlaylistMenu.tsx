import { useEffect, useRef, useState } from 'react';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Track } from '../lib/types';

interface Props {
  track: Track;
  playlists: PlaylistsApi;
  compact?: boolean;
}

export function AddToPlaylistMenu({ track, playlists }: Props) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const addTo = async (id: string) => {
    await playlists.addTrack(id, track);
    setOpen(false);
  };

  const createAndAdd = async () => {
    const playlist = await playlists.create(name.trim() || track.title);
    await playlists.addTrack(playlist.id, track);
    setName('');
    setCreating(false);
    setOpen(false);
  };

  return (
    <div className="add-menu" ref={ref}>
      <button
        className="icon-button"
        title="Add to playlist"
        aria-label={`Add ${track.title} to a playlist`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        +
      </button>
      {open && (
        <div className="add-menu-pop" onClick={(e) => e.stopPropagation()}>
          <p className="add-menu-title">Add to playlist</p>
          {playlists.playlists.length === 0 && !creating && (
            <p className="add-menu-empty">No playlists yet</p>
          )}
          <div className="add-menu-list">
            {playlists.playlists.map((playlist) => (
              <button key={playlist.id} onClick={() => void addTo(playlist.id)}>
                <span>{playlist.name}</span>
                <span className="muted">{playlist.tracks.length}</span>
              </button>
            ))}
          </div>
          {creating ? (
            <form
              className="add-menu-form"
              onSubmit={(e) => {
                e.preventDefault();
                void createAndAdd();
              }}
            >
              <input
                autoFocus
                value={name}
                placeholder="New playlist name"
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setCreating(false)}
              />
              <button type="submit" className="primary small">
                Add
              </button>
            </form>
          ) : (
            <button className="add-menu-new" onClick={() => setCreating(true)}>
              + New playlist
            </button>
          )}
        </div>
      )}
    </div>
  );
}
