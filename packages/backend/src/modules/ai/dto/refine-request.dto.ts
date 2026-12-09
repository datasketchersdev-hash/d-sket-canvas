import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const RefineRequestSchema = z.object({
  instruction: z.string().min(1).max(2000),
  currentNodes: z.array(z.unknown()),
  currentEdges: z.array(z.unknown()).optional(),
  canvasId: z.string().uuid().optional(),
  diagramType: z.string().optional(),
  language: z.string().optional(),
  provider: z.enum(['anthropic', 'openai', 'gemini']).optional(),
  model: z.string().optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class RefineRequestDto extends createZodDto(RefineRequestSchema) {}
