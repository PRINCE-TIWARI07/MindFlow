import { TrackRow } from './TrackRow';
import { formatTime } from '../lib/format';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { HistoryEntry, Track } from '../lib/types';

interface Props {
  history: HistoryEntry[];
  current: Track | null;
  playlists: PlaylistsApi;
  onPlay: (track: Track, resumeAt: number) => void;
  onQueue: (track: Track) => void;
  onClear: () => void;
}

export function HistoryView({ history, current, playlists, onPlay, onQueue, onClear }: Props) {
  return (
    <div className="list-view">
      <section className="block">
        <div className="block-heading">
          <h2 className="block-title">🕘 Recently played</h2>
          <div className="block-heading-actions">
            <span className="block-hint">{history.length} tracks</span>
            {history.length ? (
              <button className="ghost small" onClick={onClear}>
                Clear history
              </button>
            ) : null}
          </div>
        </div>

        {history.length === 0 ? (
          <p className="empty-note">Nothing played yet — your listening history will show up here.</p>
        ) : (
          <div className="track-list">
            {history.map((entry) => (
              <div key={`${entry.track.id}-${entry.playedAt}`} className="history-row">
                <TrackRow
                  track={entry.track}
                  playlists={playlists}
                  active={current?.id === entry.track.id}
                  onPlay={() => onPlay(entry.track, entry.position)}
                  onQueue={() => onQueue(entry.track)}
                />
                {entry.position > 5 ? (
                  <button
                    className="resume-chip"
                    onClick={() => onPlay(entry.track, entry.position)}
                    title="Resume where you stopped"
                  >
                    ↻ {formatTime(entry.position)}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
