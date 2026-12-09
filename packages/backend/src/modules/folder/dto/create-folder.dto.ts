import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const CreateFolderSchema = z.object({
  name: z
    .string()
    .min(1, { message: 'Folder name must not be empty' })
    .max(255, { message: 'Folder name must not exceed 255 characters' }),
  parentId: z.string().uuid({ message: 'Parent ID must be a valid UUID' }).optional(),
  color: z
    .string()
    .max(7)
    .regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, {
      message: 'Color must be a valid hex color code',
    })
    .optional(),
  icon: z.string().max(500).optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class CreateFolderDto extends createZodDto(CreateFolderSchema) {}
