import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const UpdateProfileSchema = z.object({
  name: z.string().max(100).optional(),
  avatar: z.string().url({ message: 'avatar must be a valid URL' }).nullable().optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class UpdateProfileDto extends createZodDto(UpdateProfileSchema) {}
