import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import type { AiProvider } from '../../../entities/user-ai-key.entity';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const UpsertAiKeySchema = z.object({
  provider: z.enum(['anthropic', 'openai', 'gemini']) as z.ZodType<AiProvider>,
  apiKey: z.string().min(10),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class UpsertAiKeyDto extends createZodDto(UpsertAiKeySchema) {}

// ─── Response DTO ─────────────────────────────────────────────────────────────

export class AiKeyResponseDto {
  id: string;
  provider: AiProvider;
  maskedKey: string;
  isActive: boolean;
  createdAt: Date;
}
