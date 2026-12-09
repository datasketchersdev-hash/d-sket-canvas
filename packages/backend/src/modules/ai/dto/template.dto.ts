import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { DiagramType } from './generate-canvas.dto';

/**
 * Template category enum
 */
export enum TemplateCategory {
  SOFTWARE = 'software',
  BUSINESS = 'business',
  EDUCATION = 'education',
  PERSONAL = 'personal',
  DESIGN = 'design',
  GENERAL = 'general',
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const TemplateExampleSchema = z.object({
  prompt: z.string(),
  description: z.string().optional(),
});

export const TemplateDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  diagramType: z.nativeEnum(DiagramType),
  category: z.nativeEnum(TemplateCategory),
  promptTemplate: z.string(),
  placeholders: z.array(z.string()),
  examples: z.array(TemplateExampleSchema),
  tags: z.array(z.string()),
  estimatedCredits: z.number(),
  isPremium: z.boolean(),
  thumbnailUrl: z.string().optional(),
  usageCount: z.number(),
  rating: z.number(),
});

export const TemplateListDtoSchema = z.object({
  templates: z.array(TemplateDtoSchema),
  total: z.number(),
  categories: z.array(z.nativeEnum(TemplateCategory)),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Example prompt for a template
 */
export class TemplateExampleDto {
  @Expose() prompt: string;
  @Expose() description?: string;
}

/**
 * Template DTO
 * Represents an available prompt template
 */
export class TemplateDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() description: string;
  @Expose() diagramType: DiagramType;
  @Expose() category: TemplateCategory;
  @Expose() promptTemplate: string;
  @Expose() placeholders: string[];
  @Expose() @Type(() => TemplateExampleDto) examples: TemplateExampleDto[];
  @Expose() tags: string[];
  @Expose() estimatedCredits: number;
  @Expose() isPremium: boolean;
  @Expose() thumbnailUrl?: string | undefined;
  @Expose() usageCount: number;
  @Expose() rating: number;
}

/**
 * Templates list response
 */
export class TemplateListDto {
  @Expose() @Type(() => TemplateDto) templates: TemplateDto[];
  @Expose() total: number;
  @Expose() categories: TemplateCategory[];
}
