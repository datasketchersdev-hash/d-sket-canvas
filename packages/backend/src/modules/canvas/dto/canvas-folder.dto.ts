import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const MoveCanvasToFolderSchema = z.object({
  folderId: z.string().uuid({ message: 'Folder ID must be a valid UUID' }).nullable().optional(),
});

export const CopyCanvasSchema = z.object({
  folderId: z.string().uuid({ message: 'Folder ID must be a valid UUID' }).nullable().optional(),
  name: z.string().optional(),
});

export const ReorderCanvasSchema = z.object({
  newPosition: z.coerce.number().int().min(0, { message: 'Position must be at least 0' }),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class MoveCanvasToFolderDto extends createZodDto(MoveCanvasToFolderSchema) {}
export class CopyCanvasDto extends createZodDto(CopyCanvasSchema) {}
export class ReorderCanvasDto extends createZodDto(ReorderCanvasSchema) {}
