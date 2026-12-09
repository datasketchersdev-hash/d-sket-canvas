/**
 * Canvas Snapshot DTO
 *
 * Response DTO for canvas state at a specific version.
 */

import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { ViewportDto, SettingsDto } from '../update-canvas.dto';
import { CanvasNode, CanvasEdge } from '../../../../entities';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CanvasSnapshotSchema = z.object({
  version: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  nodes: z.array(z.any()),
  edges: z.array(z.any()),
  viewport: z.any(),
  settings: z.any(),
  createdAt: z.string(),
  changedBy: z.string().nullable(),
  changedByName: z.string().nullable(),
});

// ─── Response DTO ─────────────────────────────────────────────────────────────

/**
 * Canvas snapshot at a specific version
 */
export class CanvasSnapshotDto {
  @Expose() version: number;
  @Expose() name: string;
  @Expose() description: string | null;
  @Expose() nodes: CanvasNode[];
  @Expose() edges: CanvasEdge[];
  @Expose() @Type(() => ViewportDto) viewport: ViewportDto;
  @Expose() @Type(() => SettingsDto) settings: SettingsDto;
  @Expose() createdAt: string;
  @Expose() changedBy: string | null;
  @Expose() changedByName: string | null;
}
