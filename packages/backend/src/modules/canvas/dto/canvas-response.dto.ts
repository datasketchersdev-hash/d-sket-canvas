import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import {
  CanvasStatus,
  CanvasNode,
  CanvasEdge,
  CanvasViewport,
  CanvasSettings,
} from '../../../entities/canvas.entity';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CanvasOwnerSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().nullable(),
});

export const CanvasFolderSchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const CanvasResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  ownerId: z.string(),
  folderId: z.string().nullable(),
  nodes: z.array(z.any()),
  edges: z.array(z.any()),
  viewport: z.any(),
  settings: z.any(),
  status: z.nativeEnum(CanvasStatus),
  isPublic: z.boolean(),
  publicSlug: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  version: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
  owner: CanvasOwnerSchema.optional(),
  folder: CanvasFolderSchema.nullable().optional(),
});

export const CanvasListItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.nativeEnum(CanvasStatus),
  isPublic: z.boolean(),
  thumbnailUrl: z.string().nullable(),
  nodeCount: z.number(),
  edgeCount: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
  owner: CanvasOwnerSchema.optional(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * User info for canvas response (minimal)
 */
export class CanvasOwnerDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() avatar: string | null;
}

/**
 * Folder info for canvas response (minimal)
 */
export class CanvasFolderDto {
  @Expose() id: string;
  @Expose() name: string;
}

/**
 * Canvas Response DTO
 * Full canvas details including relations
 */
export class CanvasResponseDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() description: string | null;
  @Expose() ownerId: string;
  @Expose() folderId: string | null;
  @Expose() nodes: CanvasNode[];
  @Expose() edges: CanvasEdge[];
  @Expose() viewport: CanvasViewport;
  @Expose() settings: CanvasSettings;
  @Expose() status: CanvasStatus;
  @Expose() isPublic: boolean;
  @Expose() publicSlug: string | null;
  @Expose() thumbnailUrl: string | null;
  @Expose() version: number;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
  @Expose() @Type(() => CanvasOwnerDto) owner?: CanvasOwnerDto | undefined;
  @Expose() @Type(() => CanvasFolderDto) folder?: CanvasFolderDto | null | undefined;
}

/**
 * Canvas List Item DTO
 * Minimal canvas info for list responses
 */
export class CanvasListItemDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() description: string | null;
  @Expose() status: CanvasStatus;
  @Expose() isPublic: boolean;
  @Expose() thumbnailUrl: string | null;
  @Expose() nodeCount: number;
  @Expose() edgeCount: number;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
  @Expose() @Type(() => CanvasOwnerDto) owner?: CanvasOwnerDto | undefined;
}
