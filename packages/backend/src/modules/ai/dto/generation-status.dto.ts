import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { GenerationTaskStatus } from './generate-response.dto';
import { DiagramType, DiagramStyle, Language } from './generate-canvas.dto';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const GenerationProgressSchema = z.object({
  percentage: z.number().min(0).max(100),
  currentStep: z.string(),
  totalSteps: z.number(),
  currentStepNumber: z.number(),
});

export const GenerationResultPreviewSchema = z.object({
  nodeCount: z.number(),
  edgeCount: z.number(),
  canvasId: z.string().optional(),
  thumbnailUrl: z.string().optional(),
});

export const GenerationErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const GenerationRequestSummarySchema = z.object({
  prompt: z.string(),
  diagramType: z.nativeEnum(DiagramType),
  style: z.nativeEnum(DiagramStyle).optional(),
  maxNodes: z.number().optional(),
  language: z.nativeEnum(Language).optional(),
});

export const GenerationStatusSchema = z.object({
  taskId: z.string(),
  userId: z.string(),
  status: z.nativeEnum(GenerationTaskStatus),
  request: GenerationRequestSummarySchema,
  progress: GenerationProgressSchema.optional(),
  result: GenerationResultPreviewSchema.optional(),
  error: GenerationErrorSchema.optional(),
  creditsUsed: z.number(),
  createdAt: z.date(),
  startedAt: z.date().optional(),
  completedAt: z.date().optional(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Generation progress information
 */
export class GenerationProgressDto {
  @Expose() percentage: number;
  @Expose() currentStep: string;
  @Expose() totalSteps: number;
  @Expose() currentStepNumber: number;
}

/**
 * Generation result preview
 */
export class GenerationResultPreviewDto {
  @Expose() nodeCount: number;
  @Expose() edgeCount: number;
  @Expose() canvasId?: string | undefined;
  @Expose() thumbnailUrl?: string | undefined;
}

/**
 * Generation error details
 */
export class GenerationErrorDto {
  @Expose() code: string;
  @Expose() message: string;
  @Expose() details?: Record<string, unknown> | undefined;
}

/**
 * Generation request summary
 */
export class GenerationRequestSummaryDto {
  @Expose() prompt: string;
  @Expose() diagramType: DiagramType;
  @Expose() style?: DiagramStyle | undefined;
  @Expose() maxNodes?: number | undefined;
  @Expose() language?: Language | undefined;
}

/**
 * Generation Status DTO
 * Full status information for a generation task
 */
export class GenerationStatusDto {
  @Expose() taskId: string;
  @Expose() userId: string;
  @Expose() status: GenerationTaskStatus;
  @Expose() @Type(() => GenerationRequestSummaryDto) request: GenerationRequestSummaryDto;
  @Expose() @Type(() => GenerationProgressDto) progress?: GenerationProgressDto | undefined;
  @Expose() @Type(() => GenerationResultPreviewDto) result?: GenerationResultPreviewDto | undefined;
  @Expose() @Type(() => GenerationErrorDto) error?: GenerationErrorDto | undefined;
  @Expose() creditsUsed: number;
  @Expose() createdAt: Date;
  @Expose() startedAt?: Date | undefined;
  @Expose() completedAt?: Date | undefined;
}
