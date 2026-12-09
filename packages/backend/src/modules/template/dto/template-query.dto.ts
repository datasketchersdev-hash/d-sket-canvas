import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum TemplateSortField {
  NAME = 'name',
  CREATED_AT = 'createdAt',
  UPDATED_AT = 'updatedAt',
  USAGE_COUNT = 'usageCount',
}

export enum SortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export const TemplateQuerySchema = z.object({
  category: z.string().optional(),
  search: z.string().optional(),
  isPublic: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .optional(),
  isOfficial: z
    .union([z.boolean(), z.string().transform(v => v === 'true')])
    .optional(),
  workspaceId: z.string().uuid().optional(),
  createdBy: z.string().uuid().optional(),
  tags: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.nativeEnum(TemplateSortField).default(TemplateSortField.CREATED_AT),
  sortOrder: z.nativeEnum(SortOrder).default(SortOrder.DESC),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class TemplateQueryDto extends createZodDto(TemplateQuerySchema) {}
