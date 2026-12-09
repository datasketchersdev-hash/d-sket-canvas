import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { NodeSchema } from './node.dto';
import { EdgeSchema } from './edge.dto';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const CreateCanvasSchema = z.object({
  name: z
    .string()
    .min(1, { message: 'Canvas name must not be empty' })
    .max(255, { message: 'Canvas name must not exceed 255 characters' }),
  description: z.string().max(2000).optional(),
  folderId: z.string().uuid({ message: 'Folder ID must be a valid UUID' }).optional(),
  nodes: z.array(NodeSchema).optional().default([]),
  edges: z.array(EdgeSchema).optional().default([]),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class CreateCanvasDto extends createZodDto(CreateCanvasSchema) {}
