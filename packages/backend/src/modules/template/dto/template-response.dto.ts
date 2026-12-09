import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';

// ─── Schemas ─────────────────────────────────────────────────────────────────

const TemplateCreatorSchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().optional(),
});

export const TemplateResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  category: z.string(),
  thumbnailUrl: z.string().optional(),
  isPublic: z.boolean(),
  isOfficial: z.boolean(),
  isPremium: z.boolean(),
  usageCount: z.number(),
  tags: z.array(z.string()).optional(),
  nodeCount: z.number(),
  edgeCount: z.number(),
  workspaceId: z.string().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
  creator: TemplateCreatorSchema.optional(),
});

export const TemplateListItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  category: z.string(),
  thumbnailUrl: z.string().optional(),
  isPublic: z.boolean(),
  isOfficial: z.boolean(),
  isPremium: z.boolean(),
  usageCount: z.number(),
  tags: z.array(z.string()).optional(),
  createdAt: z.date(),
  creator: TemplateCreatorSchema.optional(),
});

export const TemplateListSchema = z.object({
  items: z.array(TemplateListItemSchema),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
  totalPages: z.number(),
});

export const UseTemplateResultSchema = z.object({
  success: z.boolean(),
  canvasId: z.string(),
  nodesApplied: z.number(),
  edgesApplied: z.number(),
  templateId: z.string(),
});

export const TemplateCategorySchema = z.object({
  name: z.string(),
  count: z.number(),
});

export const TemplateCategoriesResponseSchema = z.object({
  categories: z.array(TemplateCategorySchema),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Template creator info
 */
export class TemplateCreatorDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() avatar?: string | undefined;
}

/**
 * Template response DTO
 * Full template details
 */
export class TemplateResponseDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() description?: string | undefined;
  @Expose() category: string;
  @Expose() thumbnailUrl?: string | undefined;
  @Expose() isPublic: boolean;
  @Expose() isOfficial: boolean;
  @Expose() isPremium: boolean;
  @Expose() usageCount: number;
  @Expose() tags?: string[] | undefined;
  @Expose() nodeCount: number;
  @Expose() edgeCount: number;
  @Expose() workspaceId?: string | undefined;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
  @Expose() @Type(() => TemplateCreatorDto) creator?: TemplateCreatorDto | undefined;
}

/**
 * Template list item DTO
 * Minimal template info for list responses
 */
export class TemplateListItemDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() description?: string | undefined;
  @Expose() category: string;
  @Expose() thumbnailUrl?: string | undefined;
  @Expose() isPublic: boolean;
  @Expose() isOfficial: boolean;
  @Expose() isPremium: boolean;
  @Expose() usageCount: number;
  @Expose() tags?: string[] | undefined;
  @Expose() createdAt: Date;
  @Expose() @Type(() => TemplateCreatorDto) creator?: TemplateCreatorDto | undefined;
}

/**
 * Template list response DTO
 */
export class TemplateListDto {
  @Expose() items: TemplateListItemDto[];
  @Expose() total: number;
  @Expose() page: number;
  @Expose() limit: number;
  @Expose() totalPages: number;
}

/**
 * Use template result DTO
 */
export class UseTemplateResultDto {
  @Expose() success: boolean;
  @Expose() canvasId: string;
  @Expose() nodesApplied: number;
  @Expose() edgesApplied: number;
  @Expose() templateId: string;
}

/**
 * Template categories response
 */
export class TemplateCategoryDto {
  @Expose() name: string;
  @Expose() count: number;
}

export class TemplateCategoriesResponseDto {
  @Expose() categories: TemplateCategoryDto[];
}
