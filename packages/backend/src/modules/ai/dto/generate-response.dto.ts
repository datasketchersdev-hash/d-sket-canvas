import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose } from 'class-transformer';

/**
 * Generation task status
 */
export enum GenerationTaskStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

// Stream URL preserves the backend global prefix: /api/v1/ai/generate/${taskId}/stream
export const GenerateResponseSchema = z.object({
  taskId: z.string(),
  status: z.nativeEnum(GenerationTaskStatus),
  estimatedCredits: z.number(),
  estimatedTimeSeconds: z.number(),
  createdAt: z.date(),
  canvasId: z.string().optional(),
  streamUrl: z.string().optional(),
});

// ─── Response DTO ─────────────────────────────────────────────────────────────

/**
 * Generate Response DTO
 * Returned when initiating an AI generation task
 */
export class GenerateResponseDto {
  @Expose() taskId: string;
  @Expose() status: GenerationTaskStatus;
  @Expose() estimatedCredits: number;
  @Expose() estimatedTimeSeconds: number;
  @Expose() createdAt: Date;
  @Expose() canvasId?: string | undefined;
  @Expose() streamUrl?: string | undefined;
}
