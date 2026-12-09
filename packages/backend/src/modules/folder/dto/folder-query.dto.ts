import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const FolderTreeQuerySchema = z.object({
  maxDepth: z.coerce.number().int().min(1).max(10).optional(),
  includeArchived: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .optional(),
  includeCanvases: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .optional(),
});

export const FolderSearchQuerySchema = z.object({
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(['name', 'createdAt', 'updatedAt', 'sortOrder']).default('name'),
  sortOrder: z.enum(['ASC', 'DESC']).default('ASC'),
  includeArchived: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .default(false),
});

export const FolderChildrenQuerySchema = z.object({
  includeArchived: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .optional(),
  includeCanvases: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .optional(),
  sortBy: z.enum(['name', 'createdAt', 'updatedAt', 'sortOrder']).optional(),
  sortOrder: z.enum(['ASC', 'DESC']).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class FolderTreeQueryDto extends createZodDto(FolderTreeQuerySchema) {}
export class FolderSearchQueryDto extends createZodDto(FolderSearchQuerySchema) {}
export class FolderChildrenQueryDto extends createZodDto(FolderChildrenQuerySchema) {}
