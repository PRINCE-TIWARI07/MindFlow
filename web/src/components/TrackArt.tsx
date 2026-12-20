import { useEffect, useState } from 'react';
import type { Track } from '../lib/types';

interface Props {
  track: Track;
  className?: string;
}

export function TrackArt({ track, className }: Props) {
  const urls = [track.artwork, ...(track.artworkMirrors ?? [])].filter(
    (url): url is string => Boolean(url),
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [track.id, track.artwork]);

  if (index >= urls.length) {
    return <div className={`art-fallback ${className ?? ''}`}>♪</div>;
  }

  return (
    <img
      src={urls[index]}
      alt=""
      loading="lazy"
      className={className}
      onError={() => setIndex((value) => value + 1)}
    />
  );
}
