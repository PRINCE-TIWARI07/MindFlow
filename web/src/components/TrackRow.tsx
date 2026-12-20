import { AddToPlaylistMenu } from './AddToPlaylistMenu';
import { TrackArt } from './TrackArt';
import { formatTime } from '../lib/format';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Track } from '../lib/types';

interface Props {
  track: Track;
  index?: number;
  playlists: PlaylistsApi;
  active: boolean;
  onPlay: () => void;
  onQueue?: () => void;
  onRemove?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  removeLabel?: string;
  /** Small label that explains where the entry came from. */
  badge?: string;
  /** Replace this track with another one. */
  onReplace?: () => void;
}

export function TrackRow({
  track,
  index,
  playlists,
  active,
  onPlay,
  onQueue,
  onRemove,
  onMoveUp,
  onMoveDown,
  removeLabel = 'Remove',
  badge,
  onReplace,
}: Props) {
  return (
    <div className={`track-row${active ? ' is-active' : ''}`}>
      <button className="track-row-main" onClick={onPlay} title={`Play ${track.title}`}>
        {typeof index === 'number' ? <span className="track-row-index">{index + 1}</span> : null}
        <div className="track-row-art">
          <TrackArt track={track} />
          <span className="track-row-play">{active ? '❚❚' : '▶'}</span>
        </div>
        <div className="track-row-text">
          <span className="track-row-title">{track.title}</span>
          <span className="track-row-artist">
            {track.artist}
            {track.genre ? <span className="dot"> • </span> : null}
            {track.genre}
          </span>
        </div>
      </button>
      <div className="track-row-tags">
        {badge ? <span className="chip subtle">{badge}</span> : null}
        {track.isPreview ? (
          <span className="chip subtle" title="Only a 30 second preview can be streamed">
            Preview
          </span>
        ) : null}
        {track.mood ? <span className="chip subtle">{track.mood}</span> : null}
        {track.bpm ? <span className="chip subtle">{track.bpm} BPM</span> : null}
        {track.provider && track.provider !== 'audius' ? (
          <span className="chip subtle" title={`From the ${track.provider} catalogue`}>
            {track.provider}
          </span>
        ) : null}
      </div>
      <div className="track-row-actions">
        {onQueue ? (
          <button className="icon-button" title="Play next" onClick={onQueue}>
            ⤵
          </button>
        ) : null}
        {onMoveUp ? (
          <button className="icon-button" title="Move up" onClick={onMoveUp}>
            ↑
          </button>
        ) : null}
        {onMoveDown ? (
          <button className="icon-button" title="Move down" onClick={onMoveDown}>
            ↓
          </button>
        ) : null}
        {onReplace ? (
          <button className="icon-button" title="Replace with another song" onClick={onReplace}>
            ⇄
          </button>
        ) : null}
        <AddToPlaylistMenu track={track} playlists={playlists} />
        {onRemove ? (
          <button className="icon-button danger" title={removeLabel} onClick={onRemove}>
            ×
          </button>
        ) : null}
        <span className="track-row-duration">{formatTime(track.duration)}</span>
      </div>
    </div>
  );
}
