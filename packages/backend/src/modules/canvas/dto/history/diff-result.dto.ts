/**
 * Diff Result DTO
 *
 * Response DTO for diff between canvas versions.
 */

import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { CanvasNode, CanvasEdge } from '../../../../entities';

// ─── Schemas ─────────────────────────────────────────────────────────────────

const ModifiedElementSchema = z.object({
  id: z.string(),
  changes: z.record(z.string(), z.object({ before: z.unknown(), after: z.unknown() })),
});

const NodesDiffSchema = z.object({
  added: z.array(z.any()),
  removed: z.array(z.any()),
  modified: z.array(ModifiedElementSchema),
});

const EdgesDiffSchema = z.object({
  added: z.array(z.any()),
  removed: z.array(z.any()),
  modified: z.array(ModifiedElementSchema),
});

export const DiffResultSchema = z.object({
  fromVersion: z.number(),
  toVersion: z.number(),
  nodes: NodesDiffSchema,
  edges: EdgesDiffSchema,
  summary: z.object({
    totalNodesChanged: z.number(),
    totalEdgesChanged: z.number(),
  }),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * A single modified element with its changes
 */
export class ModifiedElementDto {
  @Expose() id: string;
  @Expose() changes: Record<string, { before: unknown; after: unknown }>;
}

/**
 * Diff for nodes between two versions
 */
export class NodesDiffDto {
  @Expose() added: CanvasNode[];
  @Expose() removed: CanvasNode[];
  @Expose() @Type(() => ModifiedElementDto) modified: ModifiedElementDto[];
}

/**
 * Diff for edges between two versions
 */
export class EdgesDiffDto {
  @Expose() added: CanvasEdge[];
  @Expose() removed: CanvasEdge[];
  @Expose() @Type(() => ModifiedElementDto) modified: ModifiedElementDto[];
}

/**
 * Complete diff result between two canvas versions
 */
export class DiffResultDto {
  @Expose() fromVersion: number;
  @Expose() toVersion: number;
  @Expose() @Type(() => NodesDiffDto) nodes: NodesDiffDto;
  @Expose() @Type(() => EdgesDiffDto) edges: EdgesDiffDto;
  @Expose() summary: {
    totalNodesChanged: number;
    totalEdgesChanged: number;
  };
}
