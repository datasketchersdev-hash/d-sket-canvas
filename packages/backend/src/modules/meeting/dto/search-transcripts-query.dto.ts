import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const SearchTranscriptsQuerySchema = z.object({
  q: z.string().min(1).max(200).optional(),
  canvasId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class SearchTranscriptsQueryDto extends createZodDto(SearchTranscriptsQuerySchema) {}
