import { AddToPlaylistMenu } from './AddToPlaylistMenu';
import { TrackArt } from './TrackArt';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Track } from '../lib/types';

interface Props {
  track: Track;
  playlists: PlaylistsApi;
  active: boolean;
  onPlay: () => void;
  onQueue: () => void;
}

export function TrackCard({ track, playlists, active, onPlay, onQueue }: Props) {
  return (
    <div className={`track-card${active ? ' is-active' : ''}`}>
      <div className="track-card-art">
        <TrackArt track={track} />
        <button className="track-card-play" onClick={onPlay} title={`Play ${track.title}`}>
          {active ? '❚❚' : '▶'}
        </button>
      </div>
      <div className="track-card-body">
        <span className="track-card-title" title={track.title}>
          {track.title}
        </span>
        <span className="track-card-artist">{track.artist}</span>
        <div className="track-card-meta">
          {track.mood ? <span className="chip subtle">{track.mood}</span> : null}
          {track.genre ? <span className="chip subtle">{track.genre}</span> : null}
          {track.isPreview ? (
            <span className="chip subtle" title="Only a 30 second preview can be streamed">
              Preview
            </span>
          ) : null}
          {track.provider && track.provider !== 'audius' ? (
            <span className="chip subtle" title={`From the ${track.provider} catalogue`}>
              {track.provider}
            </span>
          ) : null}
        </div>
      </div>
      <div className="track-card-actions">
        <button className="icon-button" title="Play next" onClick={onQueue}>
          ⤵
        </button>
        <AddToPlaylistMenu track={track} playlists={playlists} />
      </div>
    </div>
  );
}
