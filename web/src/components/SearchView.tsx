import { TrackRow } from './TrackRow';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Track } from '../lib/types';

interface Props {
  query: string;
  tracks: Track[];
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  current: Track | null;
  playlists: PlaylistsApi;
  onPlay: (track: Track) => void;
  onQueue: (track: Track) => void;
}

export function SearchView({
  query,
  tracks,
  loading,
  loadingMore = false,
  hasMore = false,
  onLoadMore,
  current,
  playlists,
  onPlay,
  onQueue,
}: Props) {
  return (
    <div className="list-view">
      <div className="block-heading">
        <h2 className="block-title">Results for “{query}”</h2>
        <span className="block-hint">{loading ? 'searching…' : `${tracks.length} tracks`}</span>
      </div>
      {tracks.length === 0 && !loading ? (
        <p className="empty-note">No songs matched that search. Try a mood word like “sad” or “dance”.</p>
      ) : (
        <>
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
          {hasMore && onLoadMore ? (
            <div className="load-more">
              <button className="load-more-button" onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : 'Load more songs'}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
