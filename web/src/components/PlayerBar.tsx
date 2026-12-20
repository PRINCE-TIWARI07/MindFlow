import { AddToPlaylistMenu } from './AddToPlaylistMenu';
import { TrackArt } from './TrackArt';
import { formatTime } from '../lib/format';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { AudioQuality, RepeatMode, Track } from '../lib/types';
import type { PlaybackStatus } from '../lib/playbackState';

interface Props {
  current: Track | null;
  playing: boolean;
  /** True when the browser blocked playback and the user has to press play. */
  blocked?: boolean;
  /** The state the player actually reached. */
  status?: PlaybackStatus;
  /** Verified information about the audio, when it was checked. */
  quality?: AudioQuality | null;
  /** True when the full recording of the current track is available. */
  fullVersionAvailable?: boolean;
  onFindFullVersion?: () => void;
  progress: number;
  duration: number;
  volume: number;
  loading: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  resume: { track: Track; position: number } | null;
  playlists: PlaylistsApi;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (fraction: number) => void;
  onVolume: (value: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onResume: () => void;
}

export function PlayerBar({
  current,
  playing,
  blocked = false,
  status = 'idle',
  quality = null,
  fullVersionAvailable = false,
  onFindFullVersion,
  progress,
  duration,
  volume,
  loading,
  shuffle,
  repeat,
  resume,
  playlists,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onVolume,
  onToggleShuffle,
  onCycleRepeat,
  onResume,
}: Props) {
  return (
    <footer className="player-bar">
      <div className="player-now">
        {current ? (
          <>
            <div className="player-art">
              <TrackArt track={current} />
            </div>
            <div className="player-meta">
              <span className="player-title">{current.title}</span>
              <span className="player-artist">
                {current.artist}
                {current.genre ? <span className="dot"> • </span> : null}
                {current.genre}
              </span>
              <span className="player-source">
                {current.isPreview ? (
                  <span className="chip subtle" title="Only a 30 second preview can be streamed">
                    Preview only
                  </span>
                ) : null}
                {quality?.verified ? (
                  <span className="chip subtle" title={`Verified from the ${quality.source} source`}>
                    {quality.label}
                  </span>
                ) : null}
                {current.isPreview && fullVersionAvailable && onFindFullVersion ? (
                  <button
                    className="resume-chip"
                    onClick={onFindFullVersion}
                    title="Play the complete recording"
                  >
                    ⇄ Full version
                  </button>
                ) : null}
              </span>
            </div>
            <AddToPlaylistMenu track={current} playlists={playlists} />
            {resume ? (
              <button className="resume-chip" onClick={onResume} title="Resume where you stopped">
                ↻ Resume
              </button>
            ) : null}
          </>
        ) : (
          <div className="player-meta">
            <span className="player-title">Nothing playing</span>
            <span className="player-artist">Search for a song to start the mood engine</span>
          </div>
        )}
      </div>

      <div className="player-controls">
        <div className="player-buttons">
          <button
            className={`icon-button${shuffle ? ' is-on' : ''}`}
            title="Shuffle"
            onClick={onToggleShuffle}
          >
            ⤮
          </button>
          <button className="icon-button" title="Previous" onClick={onPrevious} disabled={!current}>
            ⏮
          </button>
          <button
            className="play-button"
            onClick={onTogglePlay}
            disabled={!current}
            title={playing ? 'Pause' : 'Play'}
          >
            {status === 'loading' || loading ? '…' : playing ? '❚❚' : '▶'}
          </button>          <button className="icon-button" title="Next" onClick={onNext} disabled={!current}>
            ⏭
          </button>
          <button
            className={`icon-button repeat-${repeat}${repeat === 'one' ? ' is-on' : ''}`}
            title={`Repeat: ${repeat}`}
            onClick={onCycleRepeat}
          >
            {repeat === 'one' ? '🔂' : '🔁'}
          </button>
        </div>
        <div className="player-progress">
          <span className="time">{formatTime(progress * duration)}</span>
          <input
            className="seek"
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => onSeek(Number(e.target.value) / 1000)}
            style={{ ['--fill' as string]: `${progress * 100}%` }}
            disabled={!current}
          />
          <span className="time">{formatTime(duration)}</span>
        </div>
        {blocked ? (
          <p className="player-blocked" role="status">
            Playback was blocked — press ▶ to start.
          </p>
        ) : status === 'buffering' ? (
          <p className="player-blocked" role="status">
            Buffering…
          </p>
        ) : null}
      </div>

      <div className="player-extra">
        <span className="icon-button" aria-hidden>
          🔊
        </span>
        <input
          className="volume"
          type="range"
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          onChange={(e) => onVolume(Number(e.target.value) / 100)}
          style={{ ['--fill' as string]: `${volume * 100}%` }}
        />
      </div>
    </footer>
  );
}
