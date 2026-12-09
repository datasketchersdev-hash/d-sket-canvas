import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose } from 'class-transformer';
import { ExportFormat } from '../../../entities/export-settings.entity';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const ExportResultSchema = z.object({
  url: z.string(),
  filename: z.string(),
  size: z.number(),
  format: z.nativeEnum(ExportFormat),
  mimeType: z.string(),
  expiresAt: z.date(),
  canvasId: z.string().optional(),
  canvasName: z.string().optional(),
});

export const ExportPreviewSchema = z.object({
  thumbnailUrl: z.string(),
  width: z.number(),
  height: z.number(),
  size: z.number(),
  generatedAt: z.date(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Export result DTO
 * Contains the result of an export operation
 */
export class ExportResultDto {
  @Expose() url: string;
  @Expose() filename: string;
  @Expose() size: number;
  @Expose() format: ExportFormat;
  @Expose() mimeType: string;
  @Expose() expiresAt: Date;
  @Expose() canvasId?: string;
  @Expose() canvasName?: string;
}

/**
 * Export preview result DTO
 * Contains thumbnail preview information
 */
export class ExportPreviewDto {
  @Expose() thumbnailUrl: string;
  @Expose() width: number;
  @Expose() height: number;
  @Expose() size: number;
  @Expose() generatedAt: Date;
}
