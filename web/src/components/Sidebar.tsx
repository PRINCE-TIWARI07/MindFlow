import { useState } from 'react';
import type { Mood, Playlist, ProviderInfo } from '../lib/types';

interface Props {
  moods: Mood[];
  activeMoodId: string | null;
  onSelectMood: (id: string) => void;
  playlists: Playlist[];
  activePlaylistId: string | null;
  onOpenPlaylist: (id: string) => void;
  onCreatePlaylist: () => void;
  onDeletePlaylist: (id: string) => void;
  onRenamePlaylist: (id: string, name: string) => void;
  view: string;
  onOpenTrending: () => void;
  onOpenHistory: () => void;
  onOpenRadio: () => void;
  onOpenAi: () => void;
  providers: ProviderInfo[];
}

export function Sidebar({
  moods,
  activeMoodId,
  onSelectMood,
  playlists,
  activePlaylistId,
  onOpenPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onRenamePlaylist,
  view,
  onOpenTrending,
  onOpenHistory,
  onOpenRadio,
  onOpenAi,
  providers,
}: Props) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  return (
    <aside className="sidebar">
      <div className="sidebar-scroll">
        <section className="sidebar-section">
          <nav className="mood-nav">
            <button
              className={`mood-nav-item${view === 'radio' ? ' is-active' : ''}`}
              onClick={onOpenRadio}
            >
              <span className="mood-nav-emoji">🏠</span>
              <span className="mood-nav-label">Mood radio</span>
            </button>
            <button
              className={`mood-nav-item${view === 'trending' ? ' is-active' : ''}`}
              onClick={onOpenTrending}
            >
              <span className="mood-nav-emoji">🔥</span>
              <span className="mood-nav-label">Trending</span>
            </button>
            <button
              className={`mood-nav-item${view === 'history' ? ' is-active' : ''}`}
              onClick={onOpenHistory}
            >
              <span className="mood-nav-emoji">🕘</span>
              <span className="mood-nav-label">Recently played</span>
            </button>
          </nav>
        </section>

        <section className="sidebar-section">
          <h3>Moods</h3>
          <nav className="mood-nav">
            {moods.map((mood) => (
              <button
                key={mood.id}
                className={`mood-nav-item${activeMoodId === mood.id ? ' is-active' : ''}`}
                style={{ ['--mood' as string]: mood.color, ['--mood2' as string]: mood.color2 }}
                onClick={() => onSelectMood(mood.id)}
              >
                <span className="mood-nav-emoji">{mood.emoji}</span>
                <span className="mood-nav-label">{mood.label}</span>
              </button>
            ))}
          </nav>
        </section>

        <section className="sidebar-section">
          <div className="sidebar-heading">
            <h3>Your playlists</h3>
            <button className="icon-button" title="New playlist" onClick={onCreatePlaylist}>
              +
            </button>
          </div>
          <button className="ai-button" onClick={onOpenAi}>
            ✨ Create with AI
          </button>
          {playlists.length === 0 ? (
            <p className="sidebar-empty">No playlists yet. Create one and start collecting songs.</p>
          ) : (
            <ul className="playlist-nav">
              {playlists.map((playlist) => (
                <li key={playlist.id}>
                  {renamingId === playlist.id ? (
                    <form
                      className="rename-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        onRenamePlaylist(playlist.id, draftName);
                        setRenamingId(null);
                      }}
                    >
                      <input
                        autoFocus
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        onBlur={() => setRenamingId(null)}
                      />
                    </form>
                  ) : (
                    <div
                      className={`playlist-nav-item${activePlaylistId === playlist.id ? ' is-active' : ''}`}
                    >
                      <button
                        className="playlist-nav-open"
                        onClick={() => onOpenPlaylist(playlist.id)}
                        title={playlist.name}
                      >
                        <span className="playlist-nav-icon">♫</span>
                        <span className="playlist-nav-name">{playlist.name}</span>
                        <span className="playlist-nav-count">{playlist.tracks.length}</span>
                      </button>
                      <div className="playlist-nav-tools">
                        <button
                          className="icon-button"
                          title="Rename"
                          onClick={() => {
                            setDraftName(playlist.name);
                            setRenamingId(playlist.id);
                          }}
                        >
                          ✎
                        </button>
                        <button
                          className="icon-button danger"
                          title="Delete playlist"
                          onClick={() => onDeletePlaylist(playlist.id)}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="sidebar-section">
          <h3>Catalogues</h3>
          <ul className="provider-list">
            {providers.map((provider) => (
              <li
                key={provider.id}
                className={`provider-item${provider.enabled ? '' : ' is-off'}`}
                title={
                  provider.enabled
                    ? provider.audio === 'full'
                      ? `${provider.label} — full tracks`
                      : `${provider.label} — 30 second previews`
                    : `${provider.label} — not configured`
                }
              >
                <span className="provider-name">{provider.label}</span>
                <span className="provider-kind">
                  {!provider.enabled
                    ? 'off'
                    : provider.audio === 'full'
                      ? 'full tracks'
                      : 'previews'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </aside>
  );
}
