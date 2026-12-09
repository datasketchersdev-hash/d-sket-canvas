import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose } from 'class-transformer';
import { ImportSourceFormat, ImportStatus } from '../../../entities/import-history.entity';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const ImportResultSchema = z.object({
  success: z.boolean(),
  nodesImported: z.number(),
  edgesImported: z.number(),
  warnings: z.array(z.string()).optional(),
  detectedFormat: z.nativeEnum(ImportSourceFormat).optional(),
  canvasId: z.string(),
  importHistoryId: z.string().optional(),
  importedAt: z.date(),
});

export const ValidationResultSchema = z.object({
  valid: z.boolean(),
  format: z.nativeEnum(ImportSourceFormat).optional(),
  errors: z.array(z.string()).optional(),
  warnings: z.array(z.string()).optional(),
  preview: z
    .object({
      nodeCount: z.number(),
      edgeCount: z.number(),
      nodeTypes: z.record(z.string(), z.number()),
    })
    .optional(),
});

export const ImportHistoryItemSchema = z.object({
  id: z.string(),
  sourceFormat: z.nativeEnum(ImportSourceFormat),
  originalFilename: z.string().optional(),
  fileSize: z.number().optional(),
  status: z.nativeEnum(ImportStatus),
  nodesImported: z.number(),
  edgesImported: z.number(),
  errorMessage: z.string().optional(),
  createdAt: z.date(),
  importedAt: z.date().optional(),
});

export const ImportHistoryListSchema = z.object({
  items: z.array(ImportHistoryItemSchema),
  total: z.number(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Import result DTO
 * Contains the result of an import operation
 */
export class ImportResultDto {
  @Expose() success: boolean;
  @Expose() nodesImported: number;
  @Expose() edgesImported: number;
  @Expose() warnings?: string[];
  @Expose() detectedFormat?: ImportSourceFormat;
  @Expose() canvasId: string;
  @Expose() importHistoryId?: string;
  @Expose() importedAt: Date;
}

/**
 * Import validation result DTO
 */
export class ValidationResultDto {
  @Expose() valid: boolean;
  @Expose() format?: ImportSourceFormat | undefined;
  @Expose() errors?: string[] | undefined;
  @Expose() warnings?: string[] | undefined;
  @Expose() preview?: {
    nodeCount: number;
    edgeCount: number;
    nodeTypes: Record<string, number>;
  } | undefined;
}

/**
 * Import history item DTO
 */
export class ImportHistoryItemDto {
  @Expose() id: string;
  @Expose() sourceFormat: ImportSourceFormat;
  @Expose() originalFilename?: string | undefined;
  @Expose() fileSize?: number | undefined;
  @Expose() status: ImportStatus;
  @Expose() nodesImported: number;
  @Expose() edgesImported: number;
  @Expose() errorMessage?: string | undefined;
  @Expose() createdAt: Date;
  @Expose() importedAt?: Date | undefined;
}

/**
 * Import history list response
 */
export class ImportHistoryListDto {
  @Expose() items: ImportHistoryItemDto[];
  @Expose() total: number;
}
