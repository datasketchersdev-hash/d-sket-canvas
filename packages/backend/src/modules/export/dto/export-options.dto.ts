import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ExportFormat } from '../../../entities/export-settings.entity';

// ─── Nested Schemas ───────────────────────────────────────────────────────────

export const PngOptionsSchema = z.object({
  width: z.number().int().min(100).max(8192).optional(),
  height: z.number().int().min(100).max(8192).optional(),
  scale: z.number().min(0.5).max(4).optional(),
  background: z.string().optional(),
  transparent: z.boolean().optional(),
  pixelRatio: z.number().int().min(1).max(4).optional(),
});

export const PdfOptionsSchema = z.object({
  pageSize: z.enum(['A4', 'A3', 'Letter', 'Legal', 'Tabloid']).optional(),
  orientation: z.enum(['portrait', 'landscape']).optional(),
  includeTitle: z.boolean().optional(),
  includeMetadata: z.boolean().optional(),
  quality: z.number().int().min(0).max(100).optional(),
});

export const SvgOptionsSchema = z.object({
  includeStyles: z.boolean().optional(),
  minify: z.boolean().optional(),
  embedFonts: z.boolean().optional(),
  includeBackground: z.boolean().optional(),
  addViewBox: z.boolean().optional(),
});

export const JsonOptionsSchema = z.object({
  includeMetadata: z.boolean().optional(),
  prettyPrint: z.boolean().optional(),
  includeViewport: z.boolean().optional(),
  includeHistory: z.boolean().optional(),
  formatVersion: z.string().optional(),
});

export const ExportOptionsSchema = z.object({
  format: z.nativeEnum(ExportFormat),
  pngOptions: PngOptionsSchema.optional(),
  pdfOptions: PdfOptionsSchema.optional(),
  svgOptions: SvgOptionsSchema.optional(),
  jsonOptions: JsonOptionsSchema.optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class PngOptionsDto extends createZodDto(PngOptionsSchema) {}
export class PdfOptionsDto extends createZodDto(PdfOptionsSchema) {}
export class SvgOptionsDto extends createZodDto(SvgOptionsSchema) {}
export class JsonOptionsDto extends createZodDto(JsonOptionsSchema) {}
export class ExportOptionsDto extends createZodDto(ExportOptionsSchema) {}
