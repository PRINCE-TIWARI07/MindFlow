import { useState } from 'react';
import { api } from '../lib/api';
import type { Playlist, PlaylistRequest } from '../lib/types';

interface Props {
  onClose: () => void;
  onCreated: (playlist: Playlist) => void;
}

const EXAMPLES = [
  'Create a playlist for a late-night coding session with soft instrumental lo-fi music',
  'Generate an energetic Bollywood workout playlist that gradually increases in intensity',
  'Recommend relaxing acoustic Hindi songs for studying',
  'A heartbroken bhojpuri sad song playlist for a long drive',
  'Make me a party playlist with Hindi and Hollywood dance hits',
];

export function AiPlaylistDialog({ onClose, onCreated }: Props) {
  const [prompt, setPrompt] = useState('');
  const [limit, setLimit] = useState(12);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<PlaylistRequest | null>(null);

  const generate = async () => {
    if (!prompt.trim()) return;
    setBusy(true);
    setError(null);
    setRequest(null);
    try {
      const { playlist, request: parsed } = await api.generatePlaylist(prompt, limit);
      setRequest(parsed);
      onCreated(playlist);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>✨ Create a playlist with AI</h2>
          <button className="icon-button" onClick={onClose} title="Close">
            ×
          </button>
        </div>

        <p className="modal-copy">
          Describe the music you want in plain words. The mood engine reads your prompt, pulls real
          catalogue tracks and orders them into a playlist.
        </p>

        <textarea
          className="prompt-input"
          autoFocus
          rows={3}
          value={prompt}
          placeholder="e.g. a chill Hindi lo-fi playlist for studying at night"
          onChange={(e) => setPrompt(e.target.value)}
        />

        <div className="example-prompts">
          {EXAMPLES.map((example) => (
            <button key={example} className="chip" onClick={() => setPrompt(example)}>
              {example.length > 58 ? `${example.slice(0, 58)}…` : example}
            </button>
          ))}
        </div>

        <div className="modal-foot">
          <label className="limit-control">
            Tracks
            <input
              type="range"
              min={5}
              max={25}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            />
            <strong>{limit}</strong>
          </label>
          <div className="modal-actions">
            <button className="ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" onClick={() => void generate()} disabled={busy || !prompt.trim()}>
              {busy ? 'Generating…' : 'Generate playlist'}
            </button>
          </div>
        </div>

        {error ? <p className="modal-error">{error}</p> : null}

        {request ? (
          <div className="modal-insight">
            <p className="suggest-title">Understood</p>
            <div className="insight-chips">
              {request.matched.map((item) => (
                <span key={item} className="chip subtle">
                  {item}
                </span>
              ))}
            </div>
            {request.queries.length ? (
              <p className="muted small">searched for: {request.queries.join(' · ')}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
