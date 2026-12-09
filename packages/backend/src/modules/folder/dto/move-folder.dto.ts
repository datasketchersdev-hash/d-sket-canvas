import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const MoveFolderSchema = z.object({
  targetParentId: z.string().uuid({ message: 'Target parent ID must be a valid UUID' }).nullable().optional(),
});

export const ReorderFolderSchema = z.object({
  newPosition: z.number().int().min(0).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class MoveFolderDto extends createZodDto(MoveFolderSchema) {}
export class ReorderFolderDto extends createZodDto(ReorderFolderSchema) {}
