import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const UpdateFolderSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  color: z
    .string()
    .max(7)
    .regex(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, {
      message: 'Color must be a valid hex color code',
    })
    .optional(),
  icon: z.string().max(500).optional(),
  isExpanded: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class UpdateFolderDto extends createZodDto(UpdateFolderSchema) {}
