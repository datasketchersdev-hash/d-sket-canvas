import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { CanvasStatus } from '../../../entities/canvas.entity';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum SortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

export enum CanvasSortField {
  NAME = 'name',
  CREATED_AT = 'createdAt',
  UPDATED_AT = 'updatedAt',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export const CanvasQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(CanvasStatus).optional(),
  search: z.string().optional(),
  folderId: z.string().optional(), // allow 'null' string (handled in service)
  sortBy: z.nativeEnum(CanvasSortField).default(CanvasSortField.UPDATED_AT),
  sortOrder: z.nativeEnum(SortOrder).default(SortOrder.DESC),
  isPublic: z.coerce.boolean().optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class CanvasQueryDto extends createZodDto(CanvasQuerySchema) {}
