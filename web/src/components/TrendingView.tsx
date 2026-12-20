import { useEffect, useState } from 'react';
import { TrackCard } from './TrackCard';
import { api } from '../lib/api';
import type { PlaylistsApi } from '../hooks/usePlaylists';
import type { Track, TrendingCategory } from '../lib/types';

interface Props {
  current: Track | null;
  playlists: PlaylistsApi;
  onPlayTrack: (track: Track) => void;
  onQueue: (track: Track) => void;
}

export function TrendingView({ current, playlists, onPlayTrack, onQueue }: Props) {
  const [categories, setCategories] = useState<TrendingCategory[]>([]);
  const [active, setActive] = useState('bollywood');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .trendingCategories()
      .then(({ categories: list }) => setCategories(list))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .trending(active, 12)
      .then(({ tracks: list }) => {
        if (!cancelled) setTracks(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const activeCategory = categories.find((c) => c.id === active);

  return (
    <div className="list-view">
      <section className="block">
        <div className="block-heading">
          <h2 className="block-title">🔥 Trending now</h2>
          <span className="block-hint">{loading ? 'loading…' : `${tracks.length} tracks`}</span>
        </div>
        <div className="trend-chips">
          {categories.map((category) => (
            <button
              key={category.id}
              className={`chip mood-chip${category.id === active ? ' is-active' : ''}`}
              onClick={() => setActive(category.id)}
            >
              {category.emoji} {category.label}
            </button>
          ))}
        </div>
      </section>

      <section className="block">
        <h3 className="block-subtitle">
          {activeCategory ? `${activeCategory.emoji} ${activeCategory.label} favourites` : 'Loading…'}
        </h3>
        {tracks.length === 0 && !loading ? (
          <p className="empty-note">Nothing trending for this category right now.</p>
        ) : (
          <div className="card-grid">
            {tracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                playlists={playlists}
                active={current?.id === track.id}
                onPlay={() => onPlayTrack(track)}
                onQueue={() => onQueue(track)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
