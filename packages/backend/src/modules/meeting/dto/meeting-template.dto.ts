import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const CreateMeetingTemplateSchema = z.object({
  canvasId: z.string().min(1),
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  layout: z.unknown().optional(),
  options: z.unknown().optional(),
  recurrence: z.enum(['none', 'daily', 'weekly', 'biweekly', 'monthly']).optional(),
  carryOpenIssues: z.boolean().optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class CreateMeetingTemplateDto extends createZodDto(CreateMeetingTemplateSchema) {}
