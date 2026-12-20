/**
 * Playback availability and audio quality.
 *
 * A metadata record says nothing about whether the audio can actually be
 * streamed, so the availability of a track is verified against the real
 * source: a one byte range request answers with the content type and the
 * total size of the file, which is enough to measure the actual bitrate.
 *
 * Nothing is claimed that the source did not confirm. A track is only called
 * lossless when the content type says so.
 */

import type { AudioQuality, Track } from '../types.js';

export interface PlaybackAvailability {
  id: string;
  provider: string;
  /** True when the provider serves the complete recording. */
  fullPlaybackAvailable: boolean;
  /** True when a short preview can be streamed. */
  previewAvailable: boolean;
  /** The URL the player should stream from. */
  playbackUrl: string | null;
  quality: AudioQuality | null;
  durationMs: number | null;
  /** Why playback is not possible, when it is not. */
  reason: string | null;
  verifiedAt: string;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, { expires: number; value: PlaybackAvailability }>();

const LOSSLESS_TYPES = new Set(['audio/flac', 'audio/wav', 'audio/x-wav', 'audio/wave']);

/**
 * Content types that mean "this is playable audio". A JSON or HTML error page
 * is never one of them, so a 404 dressed up as `application/json` cannot be
 * mistaken for a stream.
 */
const PLAYABLE_TYPES = new Set([
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/flac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'application/octet-stream',
  'binary/octet-stream',
  'video/mp4',
  'video/webm',
]);

const FORMAT_LABELS: Record<string, string> = {
  'audio/mpeg': 'MP3',
  'audio/mp4': 'AAC',
  'audio/aac': 'AAC',
  'audio/ogg': 'Ogg',
  'audio/opus': 'Opus',
  'audio/flac': 'FLAC',
  'audio/wav': 'WAV',
  'audio/x-wav': 'WAV',
  'audio/wave': 'WAV',
  'audio/webm': 'WebM',
};

interface Probe {
  contentType: string | null;
  totalBytes: number | null;
  /** True only when the source answered with playable audio. */
  reachable?: boolean;
}

/**
 * Ask the source for the first byte. The response headers carry the content
 * type and — when the server honours ranges — the size of the whole file.
 */
export async function probeStream(url: string): Promise<Probe> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-0' },
      redirect: 'follow',
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type');
    const contentRange = res.headers.get('content-range');
    const contentLength = res.headers.get('content-length');

    // Never download the file — only the headers are needed.
    await res.body?.cancel().catch(() => undefined);

    const baseType = contentType ? contentType.split(';')[0].trim().toLowerCase() : '';
    // A 4xx/5xx or a JSON error body is not a stream.
    const reachable = res.ok && Boolean(baseType) && PLAYABLE_TYPES.has(baseType);

    let totalBytes: number | null = null;
    if (reachable) {
      if (contentRange) {
        const total = /\/(\d+)\s*$/.exec(contentRange);
        if (total) totalBytes = Number(total[1]);
      }
      if (totalBytes === null && contentLength && Number(contentLength) > 1) {
        totalBytes = Number(contentLength);
      }
    }

    return {
      contentType: baseType || null,
      totalBytes: totalBytes && totalBytes > 1 ? totalBytes : null,
      reachable,
    };
  } catch {
    // A source that cannot be reached is simply not verified.
    return { contentType: null, totalBytes: null, reachable: false };
  } finally {
    clearTimeout(timeout);
  }
}

/** Build the quality description from what the source confirmed. */
export function qualityFromProbe(
  source: string,
  probe: Probe,
  durationMs: number,
): AudioQuality {
  const format = probe.contentType ? FORMAT_LABELS[probe.contentType] : null;
  const lossless = probe.contentType ? LOSSLESS_TYPES.has(probe.contentType) : false;

  let bitrateKbps: number | null = null;
  if (probe.totalBytes && durationMs > 0) {
    // bits / milliseconds == kbps
    bitrateKbps = Math.round((probe.totalBytes * 8) / durationMs);
    // Round a lossy bitrate to a common value so the number is not falsely
    // precise. A lossless file keeps its measured bitrate.
    if (bitrateKbps > 0 && bitrateKbps < 1000) {
      const common = [320, 256, 192, 160, 128, 96, 64];
      bitrateKbps = common.reduce((best, value) =>
        Math.abs(value - bitrateKbps!) < Math.abs(best - bitrateKbps!) ? value : best,
      );
    }
  }

  const parts: string[] = [];
  if (bitrateKbps) parts.push(`${bitrateKbps} kbps`);
  if (format) parts.push(format);
  if (lossless) parts.push('lossless');

  return {
    source,
    label: parts.length ? parts.join(' ') : 'unknown',
    bitrateKbps,
    contentType: probe.contentType,
    lossless,
    verified: probe.reachable ?? Boolean(probe.contentType),
  };
}

/**
 * Verify whether a track can be played, and at what quality.
 */
export async function verifyAvailability(track: Track): Promise<PlaybackAvailability> {
  const cached = cache.get(track.id);
  if (cached && cached.expires > Date.now()) return cached.value;

  const now = new Date().toISOString();
  let value: PlaybackAvailability;

  if (!track.streamUrl) {
    value = {
      id: track.id,
      provider: track.provider,
      fullPlaybackAvailable: false,
      previewAvailable: false,
      playbackUrl: null,
      quality: null,
      durationMs: track.durationMs || null,
      reason: 'The catalogue has no playable audio for this track.',
      verifiedAt: now,
    };
  } else {
    try {
      const probe = await probeStream(track.streamUrl);
      const quality = qualityFromProbe(track.provider, probe, track.durationMs);
      const reachable = probe.reachable ?? Boolean(probe.contentType);

      value = {
        id: track.id,
        provider: track.provider,
        // The provider capability decides whether this is the full recording;
        // the probe only proves that something is there.
        fullPlaybackAvailable: track.fullPlaybackAvailable && reachable,
        previewAvailable: Boolean(track.previewUrl ?? track.streamUrl) && reachable,
        playbackUrl: reachable ? track.streamUrl : null,
        quality: reachable ? quality : null,
        durationMs: track.durationMs || null,
        reason: reachable
          ? null
          : 'The audio source could not be reached from this server.',
        verifiedAt: now,
      };
    } catch (err) {
      value = {
        id: track.id,
        provider: track.provider,
        fullPlaybackAvailable: false,
        previewAvailable: false,
        playbackUrl: null,
        quality: null,
        durationMs: track.durationMs || null,
        reason: `The audio source could not be verified (${(err as Error).message}).`,
        verifiedAt: now,
      };
    }
  }

  cache.set(track.id, { expires: Date.now() + CACHE_TTL_MS, value });
  return value;
}

export function clearAvailabilityCache(): void {
  cache.clear();
}
