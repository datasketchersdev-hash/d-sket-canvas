import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ImportSourceFormat } from '../../../entities/import-history.entity';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum MergeStrategy {
  REPLACE = 'replace',
  MERGE = 'merge',
  APPEND = 'append',
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const ImportOptionsSchema = z.object({
  format: z.nativeEnum(ImportSourceFormat).optional(),
  mergeStrategy: z.nativeEnum(MergeStrategy).default(MergeStrategy.REPLACE).optional(),
  positionOffset: z
    .object({ x: z.number(), y: z.number() })
    .optional(),
});

export const ImportFromJsonSchema = ImportOptionsSchema.extend({
  data: z.record(z.string(), z.unknown()),
});

export const ImportFromUrlSchema = ImportOptionsSchema.extend({
  url: z.url(),
});

export const ValidateImportSchema = z.object({
  data: z.record(z.string(), z.unknown()),
  format: z.nativeEnum(ImportSourceFormat).optional(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class ImportOptionsDto extends createZodDto(ImportOptionsSchema) {}
export class ImportFromJsonDto extends createZodDto(ImportFromJsonSchema) {}
export class ImportFromUrlDto extends createZodDto(ImportFromUrlSchema) {}
export class ValidateImportDto extends createZodDto(ValidateImportSchema) {}
