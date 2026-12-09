import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const CanvasSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  nodeCount: z.number(),
  edgeCount: z.number(),
  updatedAt: z.date(),
  sortOrder: z.number(),
});

export const FolderResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  workspaceId: z.string(),
  parentId: z.string().nullable(),
  path: z.string(),
  color: z.string().nullable(),
  iconUrl: z.string().nullable(),
  sortOrder: z.number(),
  isArchived: z.boolean(),
  depth: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const FolderBreadcrumbSchema = z.object({
  id: z.string(),
  name: z.string(),
  depth: z.number(),
});

export const FolderPathResponseSchema = z.object({
  path: z.string(),
  segments: z.array(FolderBreadcrumbSchema),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Canvas Summary DTO for folder contents
 */
export class CanvasSummaryDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() description: string | null;
  @Expose() thumbnailUrl: string | null;
  @Expose() nodeCount: number;
  @Expose() edgeCount: number;
  @Expose() updatedAt: Date;
  @Expose() sortOrder: number;
}

/**
 * Folder Response DTO
 * Basic folder information
 */
export class FolderResponseDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() workspaceId: string;
  @Expose() parentId: string | null;
  @Expose() path: string;
  @Expose() color: string | null;
  @Expose() iconUrl: string | null;
  @Expose() sortOrder: number;
  @Expose() isArchived: boolean;
  @Expose() depth: number;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

/**
 * Folder Tree Node DTO
 * Recursive structure for folder tree
 */
export class FolderTreeNodeDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() color: string | null;
  @Expose() icon: string | null;
  @Expose() depth: number;
  @Expose() isExpanded: boolean;
  @Expose() sortOrder: number;
  @Expose() @Type(() => FolderTreeNodeDto) children: FolderTreeNodeDto[];
  @Expose() @Type(() => CanvasSummaryDto) canvases: CanvasSummaryDto[];
}

/**
 * Folder Detail Response DTO
 * Extended folder information with children
 */
export class FolderDetailResponseDto extends FolderResponseDto {
  @Expose() @Type(() => FolderResponseDto) children: FolderResponseDto[];
  @Expose() @Type(() => CanvasSummaryDto) canvases: CanvasSummaryDto[];
  @Expose() childFolderCount: number;
  @Expose() canvasCount: number;
}

/**
 * Folder Breadcrumb DTO
 * For ancestor path display
 */
export class FolderBreadcrumbDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() depth: number;
}

/**
 * Folder Path Response DTO
 */
export class FolderPathResponseDto {
  @Expose() path: string;
  @Expose() @Type(() => FolderBreadcrumbDto) segments: FolderBreadcrumbDto[];
}
