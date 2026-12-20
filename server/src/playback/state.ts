/**
 * Shared playback state.
 *
 * The queue lives on the server so it survives a refresh and follows the user
 * to another tab or device. Queue entries remember where they came from
 * (playlist / manual / radio / mood) and who added them (user / system) so the
 * selection engine can tell automatic recommendations from the user's own
 * choices.
 */

import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AddedBy,
  PlaybackContext,
  QueueItem,
  QueueSource,
  RepeatMode,
  Track,
} from '../types.js';
import { makeQueueItem } from './context.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.MOODFLOW_DATA_DIR
  ? path.resolve(process.env.MOODFLOW_DATA_DIR)
  : process.env.VERCEL
    ? path.join(os.tmpdir(), 'moodflow-data')
    : path.resolve(here, '../../data');
const DATA_FILE = path.join(DATA_DIR, 'playback.json');

export interface HistoryEntry {
  track: Track;
  position: number;
  duration: number;
  playedAt: string;
}

export interface PlaybackState {
  queue: QueueItem[];
  context: PlaybackContext | null;
  repeat: RepeatMode;
  shuffle: boolean;
  currentId: string | null;
  currentTrack: Track | null;
  position: number;
  volume: number;
  updatedAt: string;
}

interface Store {
  state: PlaybackState;
  history: HistoryEntry[];
}

const emptyState = (): PlaybackState => ({
  queue: [],
  context: null,
  repeat: 'all',
  shuffle: false,
  currentId: null,
  currentTrack: null,
  position: 0,
  volume: 0.9,
  updatedAt: new Date().toISOString(),
});

let cache: Store | null = null;
let mtime = 0;
let writeChain: Promise<void> = Promise.resolve();

/** Older versions of the app stored bare tracks in the queue. */
function migrateQueue(value: unknown): QueueItem[] {
  if (!Array.isArray(value)) return [];
  const items: QueueItem[] = [];
  for (const entry of value) {
    if (!entry) continue;
    if (typeof entry === 'string') continue;
    const raw = entry as Partial<QueueItem> & { track?: Track; id?: string; title?: string };
    const track = raw.track ?? (raw.id ? (raw as unknown as Track) : null);
    if (!track?.id) continue;
    items.push(
      makeQueueItem(
        track,
        (raw.source ?? 'manual') as QueueSource,
        (raw.addedBy ?? 'user') as AddedBy,
      ),
    );
  }
  return items;
}

async function load(): Promise<Store> {
  // Re-read when the file changed on disk so two server instances (dev + prod)
  // never clobber each other's queue.
  const info = await stat(DATA_FILE).catch(() => null);
  if (cache && info && info.mtimeMs === mtime) return cache;

  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<Store>;
    cache = {
      state: {
        ...emptyState(),
        ...(parsed.state ?? {}),
        queue: migrateQueue(parsed.state?.queue),
      },
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch {
    if (!cache) cache = { state: emptyState(), history: [] };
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

export async function getState(): Promise<PlaybackState> {
  return (await load()).state;
}

export async function updateState(patch: Partial<PlaybackState>): Promise<PlaybackState> {
  const store = await load();
  store.state = { ...store.state, ...patch, updatedAt: new Date().toISOString() };
  await persist(store);
  return store.state;
}

export async function setQueue(queue: QueueItem[]): Promise<PlaybackState> {
  return updateState({ queue });
}

/**
 * Add tracks to the queue. Manual entries are inserted at the front and keep
 * their order; automatic entries are appended.
 */
export async function enqueue(
  tracks: Track[],
  options?: { source?: QueueSource; addedBy?: AddedBy; position?: 'next' | 'last' },
): Promise<PlaybackState> {
  const store = await load();
  const source = options?.source ?? 'manual';
  const addedBy = options?.addedBy ?? 'user';
  const existingIds = new Set(store.state.queue.map((item) => item.songId));

  const added: QueueItem[] = [];
  for (const track of tracks) {
    if (!track.id || existingIds.has(track.id)) continue;
    existingIds.add(track.id);
    added.push(makeQueueItem(track, source, addedBy));
  }

  if (!added.length) return store.state;

  const manual = store.state.queue.filter((item) => item.addedBy === 'user');
  const automatic = store.state.queue.filter((item) => item.addedBy !== 'user');

  const newManual = added.filter((item) => item.addedBy === 'user');
  const newAutomatic = added.filter((item) => item.addedBy !== 'user');

  // Manual entries always sit in front of the automatic ones and keep the
  // order the user chose.
  const mergedManual =
    options?.position === 'next' ? [...newManual, ...manual] : [...manual, ...newManual];

  store.state.queue = [...mergedManual, ...newAutomatic, ...automatic];
  store.state.updatedAt = new Date().toISOString();
  await persist(store);
  return store.state;
}

export async function removeFromQueue(trackId: string): Promise<PlaybackState> {
  const store = await load();
  store.state.queue = store.state.queue.filter((item) => item.songId !== trackId);
  store.state.updatedAt = new Date().toISOString();
  await persist(store);
  return store.state;
}

export async function reorderQueue(orderedIds: string[]): Promise<PlaybackState> {
  const store = await load();
  const byId = new Map(store.state.queue.map((item) => [item.songId, item]));
  const next: QueueItem[] = [];
  for (const id of orderedIds) {
    const item = byId.get(id);
    if (item) {
      next.push(item);
      byId.delete(id);
    }
  }
  store.state.queue = [...next, ...byId.values()];
  store.state.updatedAt = new Date().toISOString();
  await persist(store);
  return store.state;
}

export async function clearQueue(): Promise<PlaybackState> {
  const store = await load();
  store.state.queue = [];
  store.state.updatedAt = new Date().toISOString();
  await persist(store);
  return store.state;
}

export async function setContext(context: PlaybackContext | null): Promise<PlaybackState> {
  return updateState({ context });
}

export async function recordProgress(
  track: Track,
  position: number,
  duration: number,
): Promise<HistoryEntry> {
  const store = await load();
  const entry: HistoryEntry = {
    track,
    position: Math.max(0, Math.round(position)),
    duration: Math.round(duration),
    playedAt: new Date().toISOString(),
  };
  store.history = [entry, ...store.history.filter((h) => h.track.id !== track.id)].slice(0, 60);
  await persist(store);
  return entry;
}

export async function getHistory(limit = 20): Promise<HistoryEntry[]> {
  const store = await load();
  return store.history.slice(0, limit);
}

export async function clearHistory(): Promise<void> {
  const store = await load();
  store.history = [];
  await persist(store);
}
