import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { DiagramLanguage } from '../providers/llm-provider.interface';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const AnalyzeImageSchema = z.object({
  imageBase64: z.string().min(1).max(7_000_000),
  prompt: z.string().max(2000).optional(),
  selectedContext: z.string().max(5000).optional(),
  language: z.nativeEnum(DiagramLanguage).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class AnalyzeImageDto extends createZodDto(AnalyzeImageSchema) {}

// ─── Response DTO ─────────────────────────────────────────────────────────────

export class AnalyzeImageResponseDto {
  description: string;
  suggestions: string[];
  detectedElements: string[];
  creditsUsed: number;
}
