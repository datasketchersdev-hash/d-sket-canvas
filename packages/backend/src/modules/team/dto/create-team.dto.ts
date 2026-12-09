import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const CreateTeamSchema = z.object({
  name: z
    .string()
    .min(1, { message: 'Team name must not be empty' })
    .max(100, { message: 'Team name must not exceed 100 characters' }),
  slug: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
      message: 'Slug must be lowercase with hyphens (e.g., my-team)',
    })
    .optional(),
  description: z.string().max(500).optional(),
  iconUrl: z.string().max(500).optional(),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, {
      message: 'Color must be a valid hex color (e.g., #4F46E5)',
    })
    .optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class CreateTeamDto extends createZodDto(CreateTeamSchema) {}
