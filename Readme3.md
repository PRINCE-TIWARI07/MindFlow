## 🔊 Browser Playback Restrictions and Audio Error Handling

### Problem

The browser may display the following message:

> The browser blocked playback — press play to start.

This can happen when the browser prevents automatic audio playback, the audio source fails to load, or playback is attempted outside an accepted user interaction.

TuneFlow must handle browser playback restrictions gracefully without leaving the player in an incorrect state.

### Common Causes

- **Autoplay restrictions:** Browsers may block audio playback initiated automatically without a user gesture.
- **Asynchronous playback:** Playback initiated after API requests, timers, or unrelated asynchronous operations may not retain the required user activation.
- **Invalid audio source:** The URL may be unavailable, expired, unsupported, or unauthorized.
- **Audio loading failures:** Network errors, CORS restrictions, or server errors can prevent playback.
- **Incorrect player state:** The UI may display a playing state before the browser confirms successful playback.
- **Queue transition failures:** Automatically playing the next track may fail when the browser requires another user interaction.

### Expected Behavior

- Play audio directly from an explicit user interaction whenever required.
- Update the player state only after playback succeeds.
- Display an appropriate error when playback fails.
- Allow users to retry playback without refreshing the page.
- Distinguish autoplay restrictions from audio-source and network errors.
- Preserve the current song and queue when a track fails.
- Allow users to manually continue playback when automatic transitions are blocked.
- Prevent duplicate playback requests and race conditions.
- Clean up event listeners and audio resources when tracks change or components unmount.

### React Audio Player Implementation

```tsx
import { useRef, useState } from "react";

export function AudioPlayer({
  audioUrl,
}: {
  audioUrl: string;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePlay() {
    const audio = audioRef.current;
    if (!audio) return;

    setError(null);

    try {
      await audio.play();
      setIsPlaying(true);
    } catch (err) {
      setIsPlaying(false);

      if (err instanceof DOMException &&
          err.name === "NotAllowedError") {
        setError(
          "Playback was blocked. Press Play to start listening."
        );
      } else {
        setError(
          "Unable to play this track. Check the audio source."
        );
      }

      console.error("Playback failed:", err);
    }
  }

  function handlePause() {
    audioRef.current?.pause();
    setIsPlaying(false);
  }

  return (
    <div>
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onError={() => {
          setIsPlaying(false);
          setError("Unable to load this audio source.");
        }}
      />

      <button onClick={isPlaying ? handlePause : handlePlay}>
        {isPlaying ? "Pause" : "Play"}
      </button>

      {error && (
        <p role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
```

### Important Implementation Notes

- Do not call `audio.play()` automatically on initial page render unless the playback context permits it.
- Call `play()` directly inside the user's Play-button handler.
- Do not assume that `await audio.play()` will always succeed.
- Avoid using timers or unrelated asynchronous operations to simulate user interaction.
- Handle `NotAllowedError`, `NotSupportedError`, network errors, and authorization failures separately where possible.
- Ensure that audio URLs point to authorized, playable audio resources.
- If the source changes, handle loading and playback state carefully to avoid stale requests.

### Autoplay and Queue Transitions

When the current song ends:

1. Detect the `ended` event.
2. Select the next valid track from the queue.
3. Update the audio source.
4. Attempt playback according to browser policies.
5. If playback is blocked, retain the next track and display a manual Play action.
6. Resume playback after the user interacts with the player.

**Important:** A successful initial Play click does not guarantee that every future autoplay attempt will succeed. Browser behavior varies by browser, device, and playback context.

### Debugging Checklist

- [ ] Verify the audio URL in the browser's Network tab.
- [ ] Check for `403`, `404`, CORS, and network errors.
- [ ] Inspect rejected `audio.play()` promises.
- [ ] Verify that the Play button invokes playback directly.
- [ ] Confirm the audio format is supported.
- [ ] Test playback after changing tracks.
- [ ] Test automatic transitions and manual retry.
- [ ] Test Chrome, Safari, and mobile browsers.
- [ ] Confirm the UI never indicates playback before it actually starts.
- [ ] Test expired URLs and unavailable audio sources.

### Acceptance Criteria

The implementation is complete when:

- Manual playback works for valid audio sources.
- Blocked playback produces a clear and actionable message.
- Failed playback does not leave the UI stuck in the playing state.
- Users can retry playback without refreshing the page.
- Queue transitions preserve the next track when autoplay fails.
- Missing or unauthorized audio sources produce useful errors.
- No browser autoplay restriction is bypassed or misrepresented.

### References

- [MDN: HTMLMediaElement.play()](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play)
- [MDN: Autoplay guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)
- [MDN: HTMLAudioElement](https://developer.mozilla.org/en-US/docs/Web/API/HTMLAudioElement)

---

## ✅ Status — implemented

| Requirement | Where |
|---|---|
| Play inside the user's gesture, update the state only after playback succeeds | `web/src/hooks/usePlayer.ts` (`startAudio`) |
| Tell autoplay restrictions, unsupported sources and network errors apart | `web/src/lib/audio.ts` (`classifyPlaybackError`, `classifyMediaError`) |
| Retry without refreshing the page | `togglePlay()` keeps the loaded track |
| Never lose the queue or the song when playback fails | the failing track stays `current`, the queue is untouched |
| Preserve the next track when a queue transition is blocked | the server picks the track, the browser keeps it loaded |
| Prevent duplicate playback requests and stale loads | `startAudio()` guard + `loadTokenRef` |
| Clean up listeners and the audio element | the mount effect removes every listener and the element |
