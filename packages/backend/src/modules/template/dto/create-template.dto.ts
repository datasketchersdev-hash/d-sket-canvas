import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CreateTemplateSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  category: z.string().max(100),
  isPublic: z.boolean().optional().default(false),
  tags: z.array(z.string()).max(10).optional(),
  workspaceId: z.string().uuid().optional(),
  canvasId: z.string().uuid(),
});

export const UpdateTemplateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional(),
  category: z.string().max(100).optional(),
  isPublic: z.boolean().optional(),
  tags: z.array(z.string()).max(10).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class CreateTemplateDto extends createZodDto(CreateTemplateSchema) {}
export class UpdateTemplateDto extends createZodDto(UpdateTemplateSchema) {}
