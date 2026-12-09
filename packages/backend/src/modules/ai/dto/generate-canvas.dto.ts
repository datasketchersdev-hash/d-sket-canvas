import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { DiagramType, DiagramStyle, DiagramLanguage } from '../providers/llm-provider.interface';

/**
 * Re-export enums from provider (single source of truth)
 */
export { DiagramType, DiagramStyle, DiagramLanguage };

/**
 * Language alias for backward compatibility
 */
export const Language = DiagramLanguage;
export type Language = DiagramLanguage;

// ─── Schema ───────────────────────────────────────────────────────────────────

export const GenerateCanvasSchema = z.object({
  prompt: z
    .string()
    .min(10, { message: 'Prompt must be at least 10 characters' })
    .max(10000, { message: 'Prompt must not exceed 10000 characters' }),
  diagramType: z.nativeEnum(DiagramType, { message: 'Invalid diagram type' }),
  style: z.nativeEnum(DiagramStyle).optional(),
  maxNodes: z.number().int().min(5).max(100).optional(),
  canvasId: z.string().uuid({ message: 'Canvas ID must be a valid UUID' }).optional(),
  outputFormat: z.enum(['json', 'mermaid']).optional(),
  language: z.nativeEnum(DiagramLanguage).optional(),
  provider: z.enum(['anthropic', 'openai', 'gemini']).optional(),
  model: z.string().optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class GenerateCanvasDto extends createZodDto(GenerateCanvasSchema) {}
