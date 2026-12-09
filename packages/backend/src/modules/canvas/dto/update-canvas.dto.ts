import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { NodeSchema } from './node.dto';
import { EdgeSchema } from './edge.dto';
import { CanvasStatus } from '../../../entities/canvas.entity';

// ─── Nested Schemas ───────────────────────────────────────────────────────────

export const ViewportSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  zoom: z.number().optional(),
});

export const SettingsSchema = z.object({
  gridEnabled: z.boolean().optional(),
  gridSize: z.number().optional(),
  snapToGrid: z.boolean().optional(),
  showMinimap: z.boolean().optional(),
  defaultNodeWidth: z.number().optional(),
  defaultNodeHeight: z.number().optional(),
  theme: z.enum(['light', 'dark', 'auto']).optional(),
  backgroundColor: z.string().optional(),
  diagramType: z.string().optional(),
});

// ─── Schema ───────────────────────────────────────────────────────────────────

export const UpdateCanvasSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(2000).optional(),
  folderId: z.string().uuid().optional(),
  nodes: z.array(NodeSchema).optional(),
  edges: z.array(EdgeSchema).optional(),
  expectedVersion: z.number().int().min(0).optional(),
  status: z.nativeEnum(CanvasStatus).optional(),
  isPublic: z.boolean().optional(),
  publicSlug: z
    .string()
    .max(100)
    .regex(/^[a-z0-9-]+$/, {
      message: 'Public slug can only contain lowercase letters, numbers, and hyphens',
    })
    .optional(),
  thumbnailUrl: z.string().max(500).optional(),
  viewport: ViewportSchema.optional(),
  settings: SettingsSchema.optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class ViewportDto extends createZodDto(ViewportSchema) {}
export class SettingsDto extends createZodDto(SettingsSchema) {}
export class UpdateCanvasDto extends createZodDto(UpdateCanvasSchema) {}
