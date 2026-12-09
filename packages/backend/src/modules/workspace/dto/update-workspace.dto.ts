import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const UpdateWorkspaceSchema = z.object({
  name: z
    .string()
    .min(1, { message: 'Workspace name must not be empty' })
    .max(100, { message: 'Workspace name must not exceed 100 characters' })
    .optional(),
  slug: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
      message: 'Slug must be lowercase with hyphens (e.g., my-workspace)',
    })
    .optional(),
  description: z.string().max(500).optional(),
  iconUrl: z.string().max(500).optional(),
  logoUrl: z.string().max(500).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class UpdateWorkspaceDto extends createZodDto(UpdateWorkspaceSchema) {}
