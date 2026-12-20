import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Playlist, Track } from '../lib/types';

export function usePlaylists() {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { playlists: list } = await api.playlists();
      setPlaylists(list);
    } catch {
      /* surfaced through the player's error channel */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = useCallback(
    async (name: string) => {
      const { playlist } = await api.createPlaylist(name);
      setPlaylists((prev) => [...prev, playlist]);
      return playlist;
    },
    [],
  );

  const rename = useCallback(async (id: string, name: string) => {
    const { playlist } = await api.renamePlaylist(id, name);
    setPlaylists((prev) => prev.map((p) => (p.id === id ? playlist : p)));
    return playlist;
  }, []);

  const remove = useCallback(async (id: string) => {
    await api.deletePlaylist(id);
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const addTrack = useCallback(async (id: string, track: Track) => {
    const { playlist } = await api.addToPlaylist(id, track);
    setPlaylists((prev) => prev.map((p) => (p.id === id ? playlist : p)));
    return playlist;
  }, []);

  const removeTrack = useCallback(async (id: string, trackId: string) => {
    const { playlist } = await api.removeFromPlaylist(id, trackId);
    setPlaylists((prev) => prev.map((p) => (p.id === id ? playlist : p)));
    return playlist;
  }, []);

  return { playlists, loading, refresh, create, rename, remove, addTrack, removeTrack };
}

export type PlaylistsApi = ReturnType<typeof usePlaylists>;
