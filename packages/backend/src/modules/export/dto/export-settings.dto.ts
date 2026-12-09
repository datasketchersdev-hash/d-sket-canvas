import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose } from 'class-transformer';
import { ExportFormat } from '../../../entities/export-settings.entity';
import { PngOptionsSchema, PdfOptionsSchema, SvgOptionsSchema, JsonOptionsSchema } from './export-options.dto';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const SaveExportSettingsSchema = z.object({
  format: z.nativeEnum(ExportFormat),
  pngSettings: PngOptionsSchema.optional(),
  pdfSettings: PdfOptionsSchema.optional(),
  svgSettings: SvgOptionsSchema.optional(),
  jsonSettings: JsonOptionsSchema.optional(),
  isDefault: z.boolean().optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class SaveExportSettingsDto extends createZodDto(SaveExportSettingsSchema) {}

// ─── Response DTOs (no validation) ───────────────────────────────────────────

export class ExportSettingsResponseDto {
  @Expose() id: string;
  @Expose() canvasId: string;
  @Expose() userId: string;
  @Expose() format: ExportFormat;
  @Expose() settings: Record<string, unknown>;
  @Expose() isDefault: boolean;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class AllExportSettingsResponseDto {
  @Expose() canvasId: string;
  @Expose() png?: ExportSettingsResponseDto;
  @Expose() pdf?: ExportSettingsResponseDto;
  @Expose() svg?: ExportSettingsResponseDto;
  @Expose() json?: ExportSettingsResponseDto;
}
