import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Constants ────────────────────────────────────────────────────────────────

export const STT_PROVIDER_TYPES = ['canvas-stt-ws', 'whisper', 'webspeech'] as const;
export type SttProviderType = (typeof STT_PROVIDER_TYPES)[number];

// ─── Schema ───────────────────────────────────────────────────────────────────

export const SttConfigSchema = z.object({
  wsUrl: z.literal(''),
  provider: z.enum(STT_PROVIDER_TYPES),
  fallbackProviders: z.array(z.enum(STT_PROVIDER_TYPES)),
  chunkSeconds: z.number().min(0).max(60),
  restFallbackEnabled: z.boolean().default(true),
  meteredAudio: z.literal(true).optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class SttConfigResponseDto extends createZodDto(SttConfigSchema) {}
