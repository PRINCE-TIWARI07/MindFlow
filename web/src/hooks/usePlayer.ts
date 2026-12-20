import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { classifyMediaError, classifyPlaybackError } from '../lib/audio';
import {
  initialPlaybackState,
  playbackReducer,
  type PlaybackSnapshot,
} from '../lib/playbackState';
import type {
  AudioQuality,
  HistoryEntry,
  Mood,
  MoodAnalysis,
  PlaybackAvailability,
  PlaybackContext,
  PlaybackState,
  QueueItem,
  RepeatMode,
  Track,
} from '../lib/types';

const STORAGE_KEY = 'moodflow:preferences';
const POLL_INTERVAL_MS = 15000;
const PROGRESS_INTERVAL_MS = 10000;
/** How often a dropped stream is re-opened before the track is skipped. */
const MAX_RECOVERY_ATTEMPTS = 2;
const RECOVERY_BASE_MS = 800;
/** How long a stalled stream may make no progress before it is re-opened. */
const STALL_TIMEOUT_MS = 12000;

interface Preferences {
  volume: number;
  autopilot: boolean;
}

function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { volume: 0.9, autopilot: true };
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      volume: typeof parsed.volume === 'number' ? parsed.volume : 0.9,
      autopilot: parsed.autopilot !== false,
    };
  } catch {
    return { volume: 0.9, autopilot: true };
  }
}

/** The context that a track is played in. */
export type PlayContextInput =
  | { type: 'playlist'; playlistId: string }
  | { type: 'radio'; seedSongId?: string }
  | { type: 'mood'; mood: string };

/** A comparable fingerprint of the playback context. */
function contextSignature(context: PlaybackContext | null): string {
  if (!context) return 'none';
  if (context.type === 'playlist') return `playlist:${context.playlistId}`;
  if (context.type === 'radio') return `radio:${context.seedSongId}`;
  return `mood:${context.mood}`;
}

export function usePlayer() {
  const [moods, setMoods] = useState<Mood[]>([]);
  const [current, setCurrent] = useState<Track | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [context, setContext] = useState<PlaybackContext | null>(null);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [playback, setPlayback] = useState<PlaybackSnapshot>(initialPlaybackState);
  const [moodId, setMoodId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<MoodAnalysis | null>(null);
  const [moodLocked, setMoodLocked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [autopilot, setAutopilot] = useState(true);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [resumeOffer, setResumeOffer] = useState<{ track: Track; position: number } | null>(null);
  const [quality, setQuality] = useState<AudioQuality | null>(null);
  const [availability, setAvailability] = useState<PlaybackAvailability | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentRef = useRef<Track | null>(null);
  const queueRef = useRef<QueueItem[]>([]);
  const moodRef = useRef<string | null>(null);
  const historyStackRef = useRef<Track[]>([]);
  const nextRef = useRef<() => void>(() => {});
  const autopilotRef = useRef(true);
  const shuffleRef = useRef(false);
  const repeatRef = useRef<RepeatMode>('all');
  const lastSyncedAtRef = useRef<string>('');
  const preShuffleRef = useRef<QueueItem[]>([]);
  const loadTokenRef = useRef(0);
  /** Tracks a transient stream interruption so it can be retried, not skipped. */
  const recoveryRef = useRef<{ trackId: string; attempts: number; position: number } | null>(null);

  /** Drive the playback state machine. */
  const dispatch = useCallback((event: Parameters<typeof playbackReducer>[1]) => {
    setPlayback((state) => playbackReducer(state, event));
  }, []);

  currentRef.current = current;
  queueRef.current = queue;
  moodRef.current = moodId;
  autopilotRef.current = autopilot;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;

  // ---- state helpers -------------------------------------------------------

  const applyState = useCallback((state: PlaybackState) => {
    queueRef.current = state.queue ?? [];
    setQueue(state.queue ?? []);
    setContext(state.context ?? null);
    if (typeof state.shuffle === 'boolean') {
      shuffleRef.current = state.shuffle;
      setShuffle(state.shuffle);
    }
    if (state.repeat) {
      repeatRef.current = state.repeat;
      setRepeat(state.repeat);
    }
  }, []);

  // ---- audio element -------------------------------------------------------

  useEffect(() => {
    const prefs = loadPreferences();
    setVolumeState(prefs.volume);
    setAutopilot(prefs.autopilot);

    api
      .moods()
      .then((list) => {
        setMoods(list);
        setMoodId((prev) => prev ?? list[0]?.id ?? null);
      })
      .catch(() => setError('Could not reach the music service. Is the server running?'));

    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = prefs.volume;
    audio.hidden = true;
    audio.id = 'moodflow-audio';
    document.body.appendChild(audio);
    audioRef.current = audio;

    const syncTime = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
      dispatch({
        type: 'time',
        positionMs: audio.currentTime * 1000,
        durationMs: Number.isFinite(audio.duration) ? audio.duration * 1000 : undefined,
      });
    };

    const onEnded = () => {
      dispatch({ type: 'ended' });
      if (repeatRef.current === 'one') {
        audio.currentTime = 0;
        dispatch({ type: 'load', songId: currentRef.current?.id ?? '' });
        void audio.play().catch(() => undefined);
        return;
      }
      nextRef.current();
    };

    let stallTimer: number | undefined;

    /**
     * Re-open a stream that dropped, keeping the play position. Returns false
     * once the retries are used up, so the caller can surface the failure.
     */
    const recover = (track: Track): boolean => {
      const previous = recoveryRef.current;
      const attempts = previous && previous.trackId === track.id ? previous.attempts : 0;
      if (attempts >= MAX_RECOVERY_ATTEMPTS) return false;

      const currentPosition =
        Number.isFinite(audio.currentTime) && audio.currentTime > 0
          ? audio.currentTime
          : (previous?.position ?? 0);

      recoveryRef.current = { trackId: track.id, attempts: attempts + 1, position: currentPosition };
      dispatch({ type: 'buffering' });
      setError(null);

      const delay = RECOVERY_BASE_MS * 2 ** attempts;
      window.setTimeout(() => {
        if (currentRef.current?.id !== track.id) return;

        const resume = () => {
          if (currentRef.current?.id !== track.id) return;
          try {
            audio.currentTime = currentPosition;
          } catch {
            /* the browser may reject a seek before metadata arrives */
          }
          void audio.play().catch(() => setBlocked(true));
        };

        // Re-open the source so the browser makes a fresh range request.
        audio.src = track.streamUrl;
        if (audio.readyState >= 1) resume();
        else audio.addEventListener('loadedmetadata', resume, { once: true });
        audio.load();
      }, delay);

      return true;
    };

    const onError = () => {
      const track = currentRef.current;
      if (!track) return;
      const failure = classifyMediaError(audio.error?.code ?? 4);

      // A dropped connection is retried before the track is given up on.
      if ((failure.kind === 'network' || failure.kind === 'aborted') && recover(track)) {
        return;
      }

      setPlaying(false);
      setError(failure.message);
      dispatch({
        type: 'error',
        error: { kind: failure.kind, message: failure.message, retryable: failure.retryable },
      });
      if (failure.skip) {
        // Skip the broken track but keep the queue and the current song
        // around — the next track is picked by the engine. Only skip if the
        // user has not moved on in the meantime.
        const failedId = track.id;
        window.setTimeout(() => {
          if (currentRef.current?.id === failedId) nextRef.current();
        }, 900);
      }
    };

    const onPlay = () => {
      setPlaying(true);
      setBlocked(false);
      dispatch({ type: 'play' });
    };
    const onPause = () => {
      setPlaying(false);
      dispatch({ type: 'pause' });
    };
    const onBuffering = () => dispatch({ type: 'buffering' });

    /**
     * A stream can stall without ever emitting `error`. When it makes no
     * progress for too long the same recovery path is used.
     */
    const onStalled = () => {
      dispatch({ type: 'buffering' });
      window.clearTimeout(stallTimer);
      stallTimer = window.setTimeout(() => {
        const track = currentRef.current;
        if (!track || audio.paused) return;
        if (audio.readyState >= 3) return;
        if (recover(track)) return;

        const failure = classifyMediaError(2);
        setPlaying(false);
        setError(failure.message);
        dispatch({
          type: 'error',
          error: { kind: failure.kind, message: failure.message, retryable: failure.retryable },
        });
      }, STALL_TIMEOUT_MS);
    };

    /** A healthy stream clears the stall watchdog and the retry budget. */
    const onPlaying = () => {
      window.clearTimeout(stallTimer);
      recoveryRef.current = null;
    };

    audio.addEventListener('timeupdate', syncTime);
    audio.addEventListener('durationchange', syncTime);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onBuffering);
    audio.addEventListener('stalled', onStalled);
    audio.addEventListener('emptied', onBuffering);
    audio.addEventListener('playing', onPlaying);

    return () => {
      window.clearTimeout(stallTimer);
      audio.pause();
      audio.removeEventListener('timeupdate', syncTime);
      audio.removeEventListener('durationchange', syncTime);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('waiting', onBuffering);
      audio.removeEventListener('stalled', onStalled);
      audio.removeEventListener('emptied', onBuffering);
      audio.removeEventListener('playing', onPlaying);
      audio.remove();
      audioRef.current = null;
    };
  }, [dispatch]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ volume, autopilot } satisfies Preferences),
      );
    } catch {
      /* ignore storage failures */
    }
  }, [volume, autopilot]);

  // ---- restore + cross-device sync ----------------------------------------

  useEffect(() => {
    let cancelled = false;
    api
      .playbackState()
      .then(({ state }) => {
        if (cancelled) return;
        lastSyncedAtRef.current = state.updatedAt;
        applyState(state);
      })
      .catch(() => undefined);
    api
      .history(40)
      .then(({ history: entries }) => {
        if (!cancelled) setHistory(entries);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [applyState]);

  // Poll the shared server state so a second tab/device stays in sync.
  useEffect(() => {
    const timer = window.setInterval(() => {
      api
        .playbackState()
        .then(({ state }) => {
          if (!state.updatedAt || state.updatedAt === lastSyncedAtRef.current) return;
          lastSyncedAtRef.current = state.updatedAt;
          const local = queueRef.current.map((item) => item.songId).join(',');
          const remote = (state.queue ?? []).map((item) => item.songId).join(',');
          if (local !== remote || contextSignature(state.context) !== contextSignature(context)) {
            applyState(state);
          }
        })
        .catch(() => undefined);
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [applyState, context]);

  // Report listening progress so history can resume where you stopped.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const audio = audioRef.current;
      const track = currentRef.current;
      if (!audio || !track || audio.paused) return;
      api
        .reportProgress(
          track,
          audio.currentTime,
          Number.isFinite(audio.duration) ? audio.duration : track.duration,
        )
        .catch(() => undefined);
    }, PROGRESS_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  /**
   * Verify the audio of the current track against the source. The answer
   * decides whether the track is the complete recording or a preview.
   */
  const checkAvailability = useCallback(
    (track: Track) => {
      api
        .availability(track.id)
        .then(({ availability: result }) => {
          setAvailability(result);
          setQuality(result.quality);
        })
        .catch(() => {
          setAvailability(null);
          setQuality(null);
        });
    },
    [],
  );

  // ---- playback ------------------------------------------------------------

  /**
   * Start the audio. The play() call happens straight away so it keeps the
   * user activation of the click that triggered it. Duplicate requests are
   * ignored so a double click cannot start two playbacks.
   */
  const startAudio = useCallback(
    (audio: HTMLAudioElement) => {
      if (!audio.paused && !audio.ended) return;
      dispatch({ type: 'load', songId: currentRef.current?.id ?? '' });
      audio
        .play()
        .then(() => {
          setPlaying(true);
          setBlocked(false);
          setError(null);
          dispatch({ type: 'play' });
        })
        .catch((err: unknown) => {
          const failure = classifyPlaybackError(err);
          setPlaying(false);
          if (failure.kind === 'autoplay-blocked') {
            // The browser refused. The track stays loaded so the user can
            // press play again — nothing is lost.
            setBlocked(true);
          }
          setError(failure.message);
          dispatch({
            type: 'error',
            error: {
              kind: failure.kind,
              message: failure.message,
              retryable: failure.retryable,
            },
          });
        });
    },
    [dispatch],
  );

  const loadTrack = useCallback(
    (track: Track, resumeAt?: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const token = ++loadTokenRef.current;
      dispatch({ type: 'load', songId: track.id });
      // A new track starts with a fresh retry budget.
      recoveryRef.current = null;
    if (audio.src !== track.streamUrl) {
      audio.src = track.streamUrl;
      audio.currentTime = 0;
      audio.load();
    }
      if (resumeAt) {
        const applyResume = () => {
          if (token !== loadTokenRef.current) return;
          audio.currentTime = resumeAt;
        };
        if (audio.readyState >= 1) applyResume();
        else audio.addEventListener('loadedmetadata', applyResume, { once: true });
      }
    },
    [dispatch],
  );

  const detectMood = useCallback(async (track: Track) => {
    try {
      const { analysis: next } = await api.analyze(track);
      setAnalysis(next);
      if (!moodLocked) {
        setMoodId(next.moodId);
        moodRef.current = next.moodId;
      }
    } catch {
      setError('Could not work out the mood of that song.');
    }
  }, [moodLocked]);

  const playTrack = useCallback(
    (
      track: Track,
      options?: { context?: PlayContextInput; resumeAt?: number; detect?: boolean },
    ) => {
      const audio = audioRef.current;
      if (!audio) return;

      const previous = currentRef.current;
      if (previous && previous.id !== track.id) historyStackRef.current.push(previous);

      setCurrent(track);
      setError(null);
      setBlocked(false);
      setResumeOffer(null);

      loadTrack(track, options?.resumeAt);
      startAudio(audio);
      checkAvailability(track);

      // The server owns the playback context and the queue.
      const contextInput: Partial<PlaybackContext> | null = options?.context
        ? (options.context as Partial<PlaybackContext>)
        : null;

      api
        .play(track, contextInput)
        .then(({ state }) => {
          lastSyncedAtRef.current = state.updatedAt;
          applyState(state);
        })
        .catch(() => undefined);

      if (options?.detect !== false) {
        void detectMood(track);
      }
    },
    [applyState, checkAvailability, detectMood, loadTrack, startAudio],
  );

  /** Look for the complete recording of a preview-only track. */
  const findFullVersion = useCallback(() => {
    const track = currentRef.current;
    if (!track) return;
    setLoading(true);
    api
      .fullVersion(track.id)
      .then(({ song, available }) => {
        if (!song || !available) {
          setError('No complete recording of this song is available in the catalogue.');
          return;
        }
        playTrack(song, { detect: false });
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [playTrack]);

  const next = useCallback(() => {
    const audio = audioRef.current;
    api
      .nextTrack()
      .then(({ state, track, reason, stopped }) => {
        lastSyncedAtRef.current = state.updatedAt;
        applyState(state);
        if (!track || stopped) {
          if (audio) audio.pause();
          setPlaying(false);
          setError(reason || 'End of the queue.');
          return;
        }
        const previous = currentRef.current;
        if (previous && previous.id !== track.id) historyStackRef.current.push(previous);
        setCurrent(track);
        setError(null);
        setBlocked(false);
        loadTrack(track);
        checkAvailability(track);
        if (audio) startAudio(audio);
      })
      .catch(() => setError('Could not find another song.'));
  }, [applyState, checkAvailability, loadTrack, startAudio]);

  nextRef.current = next;

  const previous = useCallback(() => {
    const stack = historyStackRef.current;
    const last = stack.pop();
    if (!last) {
      const audio = audioRef.current;
      if (audio && audio.duration) audio.currentTime = 0;
      return;
    }
    playTrack(last);
  }, [playTrack]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentRef.current) return;
    if (audio.paused) {
      dispatch({ type: 'retry' });
      startAudio(audio);
    } else {
      audio.pause();
      setPlaying(false);
      dispatch({ type: 'pause' });
    }
  }, [dispatch, startAudio]);

  // ---- context -------------------------------------------------------------

  /** Switch the context without changing the current song. */
  const selectContext = useCallback(
    (input: PlayContextInput) => {
      setLoading(true);
      api
        .setContext(input as Partial<PlaybackContext>)
        .then(({ state, context: next }) => {
          lastSyncedAtRef.current = state.updatedAt;
          applyState(state);
          if (next?.type === 'mood') {
            setMoodId(next.mood);
            moodRef.current = next.mood;
            setMoodLocked(true);
          }
        })
        .catch(() => setError('Could not switch the playback context.'))
        .finally(() => setLoading(false));
    },
    [applyState],
  );

  const selectMood = useCallback(
    (id: string) => {
      const mood = moods.find((m) => m.id === id);
      if (mood) {
        setMoodId(id);
        moodRef.current = id;
        setMoodLocked(true);
        setAnalysis({
          moodId: id,
          label: mood.label,
          emoji: mood.emoji,
          color: mood.color,
          color2: mood.color2,
          confidence: 1,
          scores: [],
          evidence: ['You picked this mood'],
        });
      }
      selectContext({ type: 'mood', mood: id });
    },
    [moods, selectContext],
  );

  const playMood = useCallback(
    (id: string) => {
      const mood = moods.find((m) => m.id === id);
      if (!mood) return;
      setMoodId(id);
      moodRef.current = id;
      setMoodLocked(true);
      setLoading(true);
      api
        .queue(id, 3, [])
        .then(({ tracks }) => {
          if (!tracks.length) {
            setError('No songs found for that mood yet.');
            return;
          }
          playTrack(tracks[0], { context: { type: 'mood', mood: id }, detect: false });
        })
        .catch(() => setError('Could not start that mood.'))
        .finally(() => setLoading(false));
    },
    [moods, playTrack],
  );

  /** Play a playlist — playback stays inside that playlist. */
  const playPlaylist = useCallback(
    (playlistId: string, startTrack?: Track) => {
      if (startTrack) {
        playTrack(startTrack, { context: { type: 'playlist', playlistId } });
        return;
      }
      api
        .setContext({ type: 'playlist', playlistId })
        .then(({ state }) => {
          lastSyncedAtRef.current = state.updatedAt;
          applyState(state);
        })
        .catch(() => setError('Could not start that playlist.'));
    },
    [applyState, playTrack],
  );

  // ---- queue ---------------------------------------------------------------

  const enqueueNext = useCallback(
    (track: Track) => {
      api
        .enqueue([track], 'next')
        .then(({ state }) => {
          lastSyncedAtRef.current = state.updatedAt;
          applyState(state);
          setError(null);
        })
        .catch((err: Error) => setError(err.message));
    },
    [applyState],
  );

  const enqueueLast = useCallback(
    (track: Track) => {
      api
        .enqueue([track], 'last')
        .then(({ state }) => {
          lastSyncedAtRef.current = state.updatedAt;
          applyState(state);
        })
        .catch((err: Error) => setError(err.message));
    },
    [applyState],
  );

  const removeFromQueue = useCallback(
    (trackId: string) => {
      api
        .removeFromQueue(trackId)
        .then(({ state }) => {
          lastSyncedAtRef.current = state.updatedAt;
          applyState(state);
        })
        .catch(() => undefined);
    },
    [applyState],
  );

  const clearQueue = useCallback(() => {
    api
      .clearQueue()
      .then(({ state }) => {
        lastSyncedAtRef.current = state.updatedAt;
        applyState(state);
      })
      .catch(() => undefined);
  }, [applyState]);

  const moveInQueue = useCallback(
    (trackId: string, direction: -1 | 1) => {
      const list = [...queueRef.current];
      const index = list.findIndex((item) => item.songId === trackId);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= list.length) return;
      [list[index], list[target]] = [list[target], list[index]];
      const ids = list.map((item) => item.songId);
      api
        .reorderQueue(ids)
        .then(({ state }) => {
          lastSyncedAtRef.current = state.updatedAt;
          applyState(state);
        })
        .catch(() => undefined);
    },
    [applyState],
  );

  const toggleShuffle = useCallback(() => {
    const nextValue = !shuffleRef.current;
    shuffleRef.current = nextValue;
    setShuffle(nextValue);
    if (nextValue) {
      preShuffleRef.current = queueRef.current;
      const shuffled = [...queueRef.current];
      for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      queueRef.current = shuffled;
      setQueue(shuffled);
    } else {
      queueRef.current = preShuffleRef.current;
      setQueue(preShuffleRef.current);
    }
    api.setPlaybackState({ shuffle: nextValue }).catch(() => undefined);
  }, []);

  const cycleRepeat = useCallback(() => {
    const currentMode = repeatRef.current;
    const nextMode: RepeatMode =
      currentMode === 'off' ? 'all' : currentMode === 'all' ? 'one' : 'off';
    repeatRef.current = nextMode;
    setRepeat(nextMode);
    api.setPlaybackState({ repeat: nextMode }).catch(() => undefined);
  }, []);

  /** Start the track again where the listener stopped it. */
  const resumePlayback = useCallback(() => {
    if (!resumeOffer) return;
    playTrack(resumeOffer.track, { resumeAt: resumeOffer.position });
  }, [playTrack, resumeOffer]);

  /** Pause without changing the track. */
  const pause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setPlaying(false);
    dispatch({ type: 'pause' });
  }, [dispatch]);

  /** Resume the current track. */
  const resume = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentRef.current) return;
    dispatch({ type: 'retry' });
    startAudio(audio);
  }, [dispatch, startAudio]);

  /** The position of the play head in milliseconds. */
  const getCurrentPosition = useCallback((): number => {
    const audio = audioRef.current;
    return audio ? audio.currentTime * 1000 : 0;
  }, []);

  /** The length of the current track in milliseconds. */
  const getDuration = useCallback((): number | undefined => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return undefined;
    return audio.duration * 1000;
  }, []);

  const seek = useCallback((fraction: number) => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(Math.max(fraction, 0), 1) * audio.duration;
    }
  }, []);

  const setVolume = useCallback(
    (value: number) => {
      const clamped = Math.min(Math.max(value, 0), 1);
      if (audioRef.current) audioRef.current.volume = clamped;
      setVolumeState(clamped);
      dispatch({ type: 'volume', volume: clamped });
    },
    [dispatch],
  );

  const clearHistory = useCallback(() => {
    api
      .clearHistory()
      .then(() => setHistory([]))
      .catch(() => undefined);
  }, []);

  return {
    moods,
    current,
    queue,
    context,
    playing,
    blocked,
    playback,
    playbackStatus: playback.status,
    quality,
    availability,
    findFullVersion,
    moodId,
    analysis,
    moodLocked,
    loading,
    error,
    progress,
    duration,
    volume,
    autopilot,
    shuffle,
    repeat,
    history,
    resumeOffer,
    setResumeOffer,
    setAutopilot,
    playTrack,
    playMood,
    playPlaylist,
    togglePlay,
    pause,
    resume,
    getCurrentPosition,
    getDuration,
    next,
    previous,
    selectMood,
    selectContext,
    enqueueNext,
    enqueueLast,
    removeFromQueue,
    clearQueue,
    moveInQueue,
    toggleShuffle,
    cycleRepeat,
    resumePlayback,
    seek,
    setVolume,
    clearHistory,
    clearError: () => setError(null),
  };
}

export type Player = ReturnType<typeof usePlayer>;
