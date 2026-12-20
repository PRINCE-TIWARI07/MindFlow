import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogIndex } from './search/index.js';
import type { Playlist, Track } from './types.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.MOODFLOW_DATA_DIR
  ? path.resolve(process.env.MOODFLOW_DATA_DIR)
  : process.env.VERCEL
    ? path.join(os.tmpdir(), 'moodflow-data')
    : path.resolve(here, '../data');
const DATA_FILE = path.join(DATA_DIR, 'playlists.json');

interface Store {
  playlists: Playlist[];
}

let cache: Store | null = null;
let mtime = 0;
let writeChain: Promise<void> = Promise.resolve();

async function load(): Promise<Store> {
  // Re-read when the file changed on disk so two server instances never
  // overwrite each other's playlists.
  const info = await stat(DATA_FILE).catch(() => null);
  if (cache && info && info.mtimeMs === mtime) return cache;

  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Store;
    cache = { playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [] };
  } catch {
    if (!cache) cache = { playlists: [] };
  }
  mtime = info?.mtimeMs ?? 0;
  return cache;
}

async function persist(store: Store): Promise<void> {
  const snapshot = JSON.stringify(store, null, 2);
  writeChain = writeChain.then(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    await writeFile(tmp, snapshot, 'utf8');
    await rename(tmp, DATA_FILE);
    const info = await stat(DATA_FILE).catch(() => null);
    mtime = info?.mtimeMs ?? 0;
  });
  await writeChain;
}

export async function listPlaylists(): Promise<Playlist[]> {
  const store = await load();
  return store.playlists;
}

export async function getPlaylist(id: string): Promise<Playlist | null> {
  const store = await load();
  return store.playlists.find((p) => p.id === id) ?? null;
}

export async function createPlaylist(name: string): Promise<Playlist> {
  const store = await load();
  const now = new Date().toISOString();
  const playlist: Playlist = {
    id: randomUUID(),
    name: name.trim() || 'New Playlist',
    createdAt: now,
    updatedAt: now,
    tracks: [],
    source: 'manual',
    feedback: null,
  };
  store.playlists.push(playlist);
  await persist(store);
  return playlist;
}

export async function createGeneratedPlaylist(
  name: string,
  prompt: string,
  insight: { matched: string[]; reasoning: string[] },
  tracks: Track[],
): Promise<Playlist> {
  const store = await load();
  const now = new Date().toISOString();
  const playlist: Playlist = {
    id: randomUUID(),
    name: name.trim() || 'Generated playlist',
    createdAt: now,
    updatedAt: now,
    tracks,
    source: 'generated',
    prompt,
    insight,
    feedback: null,
  };
  store.playlists.push(playlist);
  await persist(store);
  return playlist;
}

export async function setPlaylistTracks(id: string, tracks: Track[]): Promise<Playlist | null> {
  const store = await load();
  const playlist = store.playlists.find((p) => p.id === id);
  if (!playlist) return null;
  playlist.tracks = tracks;
  playlist.updatedAt = new Date().toISOString();
  await persist(store);
  return playlist;
}

export async function setPlaylistFeedback(
  id: string,
  rating: 'up' | 'down',
): Promise<Playlist | null> {
  const store = await load();
  const playlist = store.playlists.find((p) => p.id === id);
  if (!playlist) return null;
  playlist.feedback = { rating, at: new Date().toISOString() };
  playlist.updatedAt = new Date().toISOString();
  await persist(store);
  return playlist;
}

export async function renamePlaylist(id: string, name: string): Promise<Playlist | null> {
  const store = await load();
  const playlist = store.playlists.find((p) => p.id === id);
  if (!playlist) return null;
  playlist.name = name.trim() || playlist.name;
  playlist.updatedAt = new Date().toISOString();
  await persist(store);
  return playlist;
}

export async function deletePlaylist(id: string): Promise<boolean> {
  const store = await load();
  const index = store.playlists.findIndex((p) => p.id === id);
  if (index === -1) return false;
  store.playlists.splice(index, 1);
  await persist(store);
  return true;
}

export async function addTrackToPlaylist(id: string, track: Track): Promise<Playlist | null> {
  const store = await load();
  const playlist = store.playlists.find((p) => p.id === id);
  if (!playlist) return null;
  if (!playlist.tracks.some((t) => t.id === track.id)) playlist.tracks.push(track);
  playlist.updatedAt = new Date().toISOString();
  catalogIndex.add(track);
  await persist(store);
  return playlist;
}

export async function removeTrackFromPlaylist(id: string, trackId: string): Promise<Playlist | null> {
  const store = await load();
  const playlist = store.playlists.find((p) => p.id === id);
  if (!playlist) return null;
  playlist.tracks = playlist.tracks.filter((t) => t.id !== trackId);
  playlist.updatedAt = new Date().toISOString();
  await persist(store);
  return playlist;
}

/** Reorder the tracks of a playlist. Unknown ids are ignored. */
export async function reorderPlaylistTracks(id: string, orderedIds: string[]): Promise<Playlist | null> {
  const store = await load();
  const playlist = store.playlists.find((p) => p.id === id);
  if (!playlist) return null;

  const byId = new Map(playlist.tracks.map((track) => [track.id, track]));
  const next: Track[] = [];
  for (const trackId of orderedIds) {
    const track = byId.get(trackId);
    if (track) {
      next.push(track);
      byId.delete(trackId);
    }
  }
  playlist.tracks = [...next, ...byId.values()];
  playlist.updatedAt = new Date().toISOString();
  await persist(store);
  return playlist;
}

/** Swap one track for another without changing the playlist length. */
export async function replacePlaylistTrack(
  id: string,
  trackId: string,
  replacement: Track,
): Promise<Playlist | null> {
  const store = await load();
  const playlist = store.playlists.find((p) => p.id === id);
  if (!playlist) return null;

  const index = playlist.tracks.findIndex((track) => track.id === trackId);
  if (index === -1) return null;

  playlist.tracks = playlist.tracks.map((track, i) => (i === index ? replacement : track));
  playlist.updatedAt = new Date().toISOString();
  catalogIndex.add(replacement);
  await persist(store);
  return playlist;
}

/**
 * A shareable, read-only view of a playlist. There are no accounts, so a
 * share is simply a stable link to the playlist data.
 */
export interface PlaylistShare {
  shareId: string;
  url: string;
  playlist: {
    id: string;
    name: string;
    tracks: Track[];
    createdAt: string;
    updatedAt: string;
  };
}

export function buildShare(playlist: Playlist, origin = ''): PlaylistShare {
  return {
    shareId: playlist.id,
    url: `${origin}/share/${playlist.id}`,
    playlist: {
      id: playlist.id,
      name: playlist.name,
      tracks: playlist.tracks,
      createdAt: playlist.createdAt,
      updatedAt: playlist.updatedAt,
    },
  };
}
