import { useCallback, useEffect, useMemo, useState } from 'react';
import { AiPlaylistDialog } from './components/AiPlaylistDialog';
import { HistoryView } from './components/HistoryView';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistView } from './components/PlaylistView';
import { QueuePanel } from './components/QueuePanel';
import { RadioView } from './components/RadioView';
import { SearchView } from './components/SearchView';
import { ShareView } from './components/ShareView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TrendingView } from './components/TrendingView';
import { usePlayer } from './hooks/usePlayer';
import { usePlaylists } from './hooks/usePlaylists';
import { api } from './lib/api';
import type { Playlist, ProviderInfo, Track } from './lib/types';

type View = 'radio' | 'search' | 'playlist' | 'trending' | 'history';

function sharedPlaylistId(): string | null {
  const match = window.location.pathname.match(/^\/share\/([\w-]+)/);
  return match ? match[1] : null;
}

export default function App() {
  const player = usePlayer();
  const playlists = usePlaylists();
  const [view, setView] = useState<View>('radio');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [resultQuery, setResultQuery] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const shareId = useMemo(() => sharedPlaylistId(), []);

  useEffect(() => {
    api
      .providers()
      .then(({ providers: list }) => setProviders(list))
      .catch(() => undefined);
  }, []);

  const activePlaylist = useMemo(
    () => playlists.playlists.find((p) => p.id === activePlaylistId) ?? null,
    [playlists.playlists, activePlaylistId],
  );

  const activeMood = useMemo(
    () => player.moods.find((m) => m.id === player.moodId) ?? null,
    [player.moods, player.moodId],
  );

  useEffect(() => {
    const root = document.documentElement;
    if (activeMood) {
      root.style.setProperty('--mood', activeMood.color);
      root.style.setProperty('--mood2', activeMood.color2);
    }
  }, [activeMood]);

  const runSearch = useCallback(async (value: string) => {
    const trimmed = (value ?? '').trim();
    if (!trimmed) {
      setResults([]);
      setNextCursor(null);
      setView('radio');
      return;
    }
    setSearching(true);
    setView('search');
    setResultQuery(trimmed);
    try {
      const { tracks, pagination } = await api.search(trimmed);
      setResults(tracks);
      setNextCursor(pagination.nextCursor);
    } catch {
      setResults([]);
      setNextCursor(null);
    } finally {
      setSearching(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore || !resultQuery) return;
    setLoadingMore(true);
    try {
      const { tracks, pagination } = await api.search(resultQuery, { cursor: nextCursor });
      setResults((previous) => {
        const seen = new Set(previous.map((track) => track.id));
        return [...previous, ...tracks.filter((track) => !seen.has(track.id))];
      });
      setNextCursor(pagination.nextCursor);
    } catch {
      /* keep what is already on screen */
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, resultQuery]);

  const handleSelectMood = useCallback(
    (id: string) => {
      player.selectMood(id);
      setView('radio');
    },
    [player],
  );

  const handlePlayTrack = useCallback(
    (track: Track) => {
      player.playTrack(track);
    },
    [player],
  );

  const handleCreatePlaylist = useCallback(async () => {
    const name = window.prompt('Name your playlist', 'My mood mix');
    if (name === null) return;
    const playlist = await playlists.create(name);
    setActivePlaylistId(playlist.id);
    setView('playlist');
  }, [playlists]);

  const handleDeletePlaylist = useCallback(
    async (id: string) => {
      const playlist = playlists.playlists.find((p) => p.id === id);
      if (!playlist) return;
      if (!window.confirm(`Delete playlist "${playlist.name}"?`)) return;
      await playlists.remove(id);
      if (activePlaylistId === id) {
        setActivePlaylistId(null);
        setView('radio');
      }
    },
    [activePlaylistId, playlists],
  );

  const handlePlayAll = useCallback(() => {
    if (!activePlaylist || activePlaylist.tracks.length === 0) return;
    const [first] = activePlaylist.tracks;
    // Playlist context: playback stays inside this playlist.
    player.playPlaylist(activePlaylist.id, first);
  }, [activePlaylist, player]);

  const handlePlayFromPlaylist = useCallback(
    (track: Track) => {
      if (!activePlaylist) {
        player.playTrack(track);
        return;
      }
      player.playTrack(track, { context: { type: 'playlist', playlistId: activePlaylist.id } });
    },
    [activePlaylist, player],
  );

  const handleRegenerate = useCallback(async () => {
    if (!activePlaylist) return;
    setRegenerating(true);
    try {
      const { playlist } = await api.regeneratePlaylist(activePlaylist.id);
      await playlists.refresh();
      setActivePlaylistId(playlist.id);
    } catch (err) {
      window.alert((err as Error).message);
    } finally {
      setRegenerating(false);
    }
  }, [activePlaylist, playlists]);

  const handleFeedback = useCallback(
    async (rating: 'up' | 'down') => {
      if (!activePlaylist) return;
      try {
        await api.playlistFeedback(activePlaylist.id, rating);
        await playlists.refresh();
      } catch {
        /* feedback is best-effort */
      }
    },
    [activePlaylist, playlists],
  );

  const handleMovePlaylistTrack = useCallback(
    async (trackId: string, direction: -1 | 1) => {
      if (!activePlaylist) return;
      const ids = activePlaylist.tracks.map((track) => track.id);
      const index = ids.indexOf(trackId);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= ids.length) return;
      [ids[index], ids[target]] = [ids[target], ids[index]];
      try {
        const { playlist } = await api.reorderPlaylistTracks(activePlaylist.id, ids);
        await playlists.refresh();
        setActivePlaylistId(playlist.id);
      } catch (err) {
        window.alert((err as Error).message);
      }
    },
    [activePlaylist, playlists],
  );

  const handleReplacePlaylistTrack = useCallback(
    async (trackId: string) => {
      if (!activePlaylist) return;
      const query = window.prompt('Which song should replace this one? (title or artist)');
      if (!query) return;
      try {
        const { tracks } = await api.search(query, { limit: 8 });
        const replacement = tracks[0];
        if (!replacement) {
          window.alert('No matching song found.');
          return;
        }
        const { playlist } = await api.replacePlaylistTrack(activePlaylist.id, trackId, replacement);
        await playlists.refresh();
        setActivePlaylistId(playlist.id);
      } catch (err) {
        window.alert((err as Error).message);
      }
    },
    [activePlaylist, playlists],
  );

  const handleSharePlaylist = useCallback(async () => {
    if (!activePlaylist) return;
    try {
      const { share } = await api.sharePlaylist(activePlaylist.id);
      const url = `${window.location.origin}/share/${share.shareId}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      window.alert(`Share link copied:\n${url}`);
    } catch (err) {
      window.alert((err as Error).message);
    }
  }, [activePlaylist]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        player.togglePlay();
      }
      if (e.code === 'ArrowRight') player.next();
      if (e.code === 'ArrowLeft') player.previous();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player]);

  return (
    <div className="app">
      <TopBar
        query={query}
        onQueryChange={setQuery}
        onSubmit={(value) => void runSearch(value ?? query)}
        onPlayTrack={handlePlayTrack}
        analysis={player.analysis}
        moodLocked={player.moodLocked}
        autopilot={player.autopilot}
        onToggleAutopilot={player.setAutopilot}
      />

      <Sidebar
        moods={player.moods}
        activeMoodId={player.moodId}
        onSelectMood={handleSelectMood}
        playlists={playlists.playlists}
        activePlaylistId={activePlaylistId}
        onOpenPlaylist={(id) => {
          setActivePlaylistId(id);
          setView('playlist');
        }}
        onCreatePlaylist={() => void handleCreatePlaylist()}
        onDeletePlaylist={(id) => void handleDeletePlaylist(id)}
        onRenamePlaylist={(id, name) => void playlists.rename(id, name)}
        view={view}
        onOpenRadio={() => setView('radio')}
        onOpenTrending={() => setView('trending')}
        onOpenHistory={() => setView('history')}
        onOpenAi={() => setAiOpen(true)}
        providers={providers}
      />

      <main className="main">
        {shareId ? (
          <ShareView
            shareId={shareId}
            playlists={playlists}
            current={player.current}
            onPlay={handlePlayTrack}
            onQueue={player.enqueueNext}
          />
        ) : null}

        {!shareId && view === 'radio' ? (
          <RadioView
            moods={player.moods}
            moodId={player.moodId}
            analysis={player.analysis}
            current={player.current}
            playlists={playlists}
            onSelectMood={handleSelectMood}
            onPlayMood={player.playMood}
            onPlayTrack={handlePlayTrack}
            onQueue={player.enqueueNext}
          />
        ) : null}

        {!shareId && view === 'search' ? (
          <SearchView
            query={resultQuery}
            tracks={results}
            loading={searching}
            loadingMore={loadingMore}
            hasMore={Boolean(nextCursor)}
            onLoadMore={() => void loadMore()}
            current={player.current}
            playlists={playlists}
            onPlay={handlePlayTrack}
            onQueue={player.enqueueNext}
          />
        ) : null}

        {!shareId && view === 'trending' ? (
          <TrendingView
            current={player.current}
            playlists={playlists}
            onPlayTrack={handlePlayTrack}
            onQueue={player.enqueueNext}
          />
        ) : null}

        {!shareId && view === 'history' ? (
          <HistoryView
            history={player.history}
            current={player.current}
            playlists={playlists}
            onPlay={(track, position) => player.playTrack(track, { resumeAt: position })}
            onQueue={player.enqueueNext}
            onClear={player.clearHistory}
          />
        ) : null}

        {!shareId && view === 'playlist' && activePlaylist ? (
          <PlaylistView
            playlist={activePlaylist}
            current={player.current}
            playlists={playlists}
            onPlay={handlePlayFromPlaylist}
            onQueue={player.enqueueNext}
            onRemove={(trackId) => void playlists.removeTrack(activePlaylist.id, trackId)}
            onPlayAll={handlePlayAll}
            onRegenerate={activePlaylist.source === 'generated' ? () => void handleRegenerate() : undefined}
            onFeedback={activePlaylist.source === 'generated' ? (rating) => void handleFeedback(rating) : undefined}
            regenerating={regenerating}
            onMove={(trackId, direction) => void handleMovePlaylistTrack(trackId, direction)}
            onReplace={(trackId) => void handleReplacePlaylistTrack(trackId)}
            onShare={() => void handleSharePlaylist()}
          />
        ) : null}
      </main>

      <QueuePanel
        queue={player.queue}
        current={player.current}
        moods={player.moods}
        moodId={player.moodId}
        analysis={player.analysis}
        moodLocked={player.moodLocked}
        loading={player.loading}
        shuffle={player.shuffle}
        repeat={player.repeat}
        context={player.context}
        playlists={playlists}
        onPlayTrack={handlePlayTrack}
        onQueue={player.enqueueNext}
        onSelectMood={handleSelectMood}
        onRemove={player.removeFromQueue}
        onMove={player.moveInQueue}
        onClear={player.clearQueue}
      />

      <PlayerBar
        current={player.current}
        playing={player.playing}
        blocked={player.blocked}
        status={player.playbackStatus}
        quality={player.quality}
        fullVersionAvailable={Boolean(player.availability?.fullPlaybackAvailable)}
        onFindFullVersion={player.findFullVersion}
        progress={player.progress}
        duration={player.duration}
        volume={player.volume}
        loading={player.loading}
        shuffle={player.shuffle}
        repeat={player.repeat}
        resume={player.resumeOffer}
        playlists={playlists}
        onTogglePlay={player.togglePlay}
        onNext={player.next}
        onPrevious={player.previous}
        onSeek={player.seek}
        onVolume={player.setVolume}
        onToggleShuffle={player.toggleShuffle}
        onCycleRepeat={player.cycleRepeat}
        onResume={player.resumePlayback}
      />

      {player.error ? (
        <div className="toast" role="status">
          <span>{player.error}</span>
          <button className="icon-button" onClick={player.clearError} title="Dismiss">
            ×
          </button>
        </div>
      ) : null}

      {aiOpen ? (
        <AiPlaylistDialog
          onClose={() => setAiOpen(false)}
          onCreated={(playlist: Playlist) => {
            setAiOpen(false);
            void playlists.refresh().then(() => {
              setActivePlaylistId(playlist.id);
              setView('playlist');
            });
          }}
        />
      ) : null}
    </div>
  );
}
