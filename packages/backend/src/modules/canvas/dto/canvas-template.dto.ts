import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CreateFromTemplateSchema = z.object({
  name: z.string().max(200).optional(),
  workspaceId: z.string().uuid().optional(),
});

export const SaveAsTemplateSchema = z.object({
  name: z.string().min(1).max(200),
  category: z.string().min(1).max(50),
  description: z.string().max(1000).optional(),
  isPublic: z.boolean().optional().default(false),
  tags: z.array(z.string()).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class CreateFromTemplateDto extends createZodDto(CreateFromTemplateSchema) {}
export class SaveAsTemplateDto extends createZodDto(SaveAsTemplateSchema) {}
