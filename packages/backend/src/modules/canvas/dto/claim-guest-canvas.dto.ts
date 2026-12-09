import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { NodeSchema } from './node.dto';
import { EdgeSchema } from './edge.dto';
import { ViewportSchema, SettingsSchema } from './update-canvas.dto';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const ClaimGuestCanvasSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  title: z.string().min(1).max(255).optional(),
  nodes: z.array(NodeSchema).optional().default([]),
  edges: z.array(EdgeSchema).optional().default([]),
  viewport: ViewportSchema.optional(),
  settings: SettingsSchema.optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class ClaimGuestCanvasDto extends createZodDto(ClaimGuestCanvasSchema) {}
