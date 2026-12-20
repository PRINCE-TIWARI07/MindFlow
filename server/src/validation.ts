/**
 * Request validation.
 *
 * Every route that accepts input validates it with a schema, so a malformed
 * request is answered with a clear error instead of reaching the catalogue.
 */

import { z } from 'zod';

export const trackSchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1).optional(),
  providerTrackId: z.string().optional(),
  title: z.string().min(1),
  artist: z.string().default(''),
  artists: z.array(z.string()).optional(),
  artistHandle: z.string().optional(),
  artistId: z.string().optional(),
  album: z.string().nullable().optional(),
  artwork: z.string().nullable().optional(),
  artworkMirrors: z.array(z.string()).optional(),
  duration: z.number().nonnegative().optional(),
  bpm: z.number().nullable().optional(),
  musicalKey: z.string().nullable().optional(),
  genre: z.string().nullable().optional(),
  mood: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  playCount: z.number().int().nonnegative().optional(),
  favoriteCount: z.number().int().nonnegative().optional(),
  releaseDate: z.string().nullable().optional(),
  permalink: z.string().nullable().optional(),
  license: z.string().nullable().optional(),
  explicit: z.boolean().optional(),
  streamUrl: z.string().optional(),
  previewUrl: z.string().nullable().optional(),
  externalUrl: z.string().nullable().optional(),
  isrc: z.string().nullable().optional(),
});

export const playSchema = z.object({
  track: trackSchema.optional(),
  trackId: z.string().min(1).optional(),
  context: z
    .object({
      type: z.enum(['playlist', 'radio', 'mood']),
      playlistId: z.string().min(1).optional(),
      seedSongId: z.string().min(1).optional(),
      mood: z.string().min(1).optional(),
      source: z.enum(['playlist', 'generated']).optional(),
    })
    .nullable()
    .optional(),
  keepManual: z.boolean().optional(),
});

export const contextSchema = z.object({
  context: z.object({
    type: z.enum(['playlist', 'radio', 'mood']),
    playlistId: z.string().min(1).optional(),
    seedSongId: z.string().min(1).optional(),
    mood: z.string().min(1).optional(),
    source: z.enum(['playlist', 'generated']).optional(),
  }),
  keepManual: z.boolean().optional(),
});

export const queueSchema = z.object({
  tracks: z.array(trackSchema).min(1).optional(),
  track: trackSchema.optional(),
  position: z.enum(['next', 'last']).optional(),
});

export const reorderSchema = z.object({
  ids: z.array(z.string().min(1)),
});

export const stateSchema = z.object({
  repeat: z.enum(['off', 'all', 'one']).optional(),
  shuffle: z.boolean().optional(),
  currentId: z.string().nullable().optional(),
  position: z.number().nonnegative().optional(),
  volume: z.number().min(0).max(1).optional(),
});

export const playlistNameSchema = z.object({
  name: z.string().min(1).max(200),
});

export const playlistTrackSchema = z.object({
  track: trackSchema,
});

export const playlistTracksSchema = z.object({
  ids: z.array(z.string().min(1)),
});

export const generateSchema = z.object({
  prompt: z.string().min(3).max(2000),
  limit: z.number().int().min(1).max(30).optional(),
  name: z.string().max(200).optional(),
});

export const feedbackSchema = z.object({
  rating: z.enum(['up', 'down']),
});

export const progressSchema = z.object({
  track: trackSchema,
  position: z.number().nonnegative().optional(),
  duration: z.number().nonnegative().optional(),
});

export const refillSchema = z.object({
  size: z.number().int().min(1).max(25).optional(),
});

export const searchSchema = z.object({
  q: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  cursor: z.string().max(4000).optional(),
});

export type Validated<T extends z.ZodTypeAny> = z.infer<T>;
