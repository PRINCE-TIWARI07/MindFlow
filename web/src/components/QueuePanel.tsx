import { TrackRow } from './TrackRow';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Mood, MoodAnalysis, PlaybackContext, QueueItem, RepeatMode } from '../lib/types';

interface Props {
  queue: QueueItem[];
  current: { id: string } | null;
  moods: Mood[];
  moodId: string | null;
  analysis: MoodAnalysis | null;
  moodLocked: boolean;
  loading: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  context: PlaybackContext | null;
  playlists: PlaylistsApi;
  onPlayTrack: (track: QueueItem['track']) => void;
  onQueue: (track: QueueItem['track']) => void;
  onSelectMood: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onClear: () => void;
}

const SOURCE_LABELS: Record<QueueItem['source'], string> = {
  manual: 'You added',
  playlist: 'From playlist',
  radio: 'Radio',
  mood: 'Mood pick',
};

function contextText(context: PlaybackContext | null): string {
  if (!context) return 'Free radio';
  if (context.type === 'playlist') return 'Playing a playlist — recommendations stay inside it';
  if (context.type === 'radio') return 'Radio mode — similar songs, ranked for you';
  return `Mood mode — every song matches ${context.mood}`;
}

export function QueuePanel({
  queue,
  current,
  moods,
  moodId,
  analysis,
  moodLocked,
  loading,
  shuffle,
  repeat,
  context,
  playlists,
  onPlayTrack,
  onQueue,
  onSelectMood,
  onRemove,
  onMove,
  onClear,
}: Props) {
  const mood = moods.find((m) => m.id === moodId);

  return (
    <aside className="queue-panel">
      <div className="queue-head">
        <h2>Up next</h2>
        {mood ? (
          <span
            className="queue-mood"
            style={{ ['--mood' as string]: mood.color, ['--mood2' as string]: mood.color2 }}
          >
            {mood.emoji} {mood.label}
          </span>
        ) : null}
      </div>

      <p className="queue-hint">
        {context ? (
          contextText(context)
        ) : moodLocked ? (
          `You locked the mood to ${mood?.label.toLowerCase() ?? 'this mood'}.`
        ) : (
          `Following the mood detected in the last song (${analysis?.evidence[0] ?? 'metadata'}).`
        )}
      </p>

      {queue.length === 0 ? (
        <div className="queue-empty">
          <p className="muted">
            {loading ? 'Finding songs for your mood…' : 'Nothing queued yet.'}
          </p>
        </div>
      ) : (
        <>
          <div className="track-list compact">
            {queue.map((item, index) => (
              <TrackRow
                key={item.songId}
                track={item.track}
                index={index}
                playlists={playlists}
                active={current?.id === item.songId}
                onPlay={() => onPlayTrack(item.track)}
                onQueue={() => onQueue(item.track)}
                onRemove={() => onRemove(item.songId)}
                onMoveUp={index > 0 ? () => onMove(item.songId, -1) : undefined}
                onMoveDown={index < queue.length - 1 ? () => onMove(item.songId, 1) : undefined}
                removeLabel="Remove from queue"
                badge={SOURCE_LABELS[item.source]}
              />
            ))}
          </div>
          <div className="queue-footer">
            <span className="muted small">
              {shuffle ? 'Shuffle on' : 'In order'}
              {repeat === 'one' ? ' · repeat one' : repeat === 'off' ? ' · repeat off' : ' · repeat all'}
            </span>
            <button className="ghost small" onClick={onClear}>
              Clear queue
            </button>
          </div>
        </>
      )}

      <div className="queue-moods">
        <h3>Jump to a mood</h3>
        <div className="queue-mood-chips">
          {moods.map((m) => (
            <button
              key={m.id}
              className={`chip mood-chip${m.id === moodId ? ' is-active' : ''}`}
              style={{ ['--mood' as string]: m.color, ['--mood2' as string]: m.color2 }}
              onClick={() => onSelectMood(m.id)}
            >
              {m.emoji} {m.label}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
