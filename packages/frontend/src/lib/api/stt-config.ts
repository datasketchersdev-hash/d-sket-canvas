/**
 * STT Config API
 * Fetches Speech-to-Text configuration from the backend.
 */

import { z } from 'zod';
import { api } from './client';

export const STT_PROVIDER_TYPES = ['canvas-stt-ws', 'whisper', 'webspeech'] as const;
export type SttProviderType = (typeof STT_PROVIDER_TYPES)[number];

export const SttConfigSchema = z.object({
  wsUrl: z.literal(''),
  provider: z.enum(STT_PROVIDER_TYPES),
  fallbackProviders: z.array(z.enum(STT_PROVIDER_TYPES)),
  chunkSeconds: z.number().min(0).max(60),
  restFallbackEnabled: z.boolean(),
  meteredAudio: z.literal(true).optional(),
});

export type SttConfig = z.infer<typeof SttConfigSchema>;

export async function fetchSttConfig(): Promise<SttConfig> {
  const raw = await api.get<unknown>('/stt/config');
  return SttConfigSchema.parse(raw);
}
