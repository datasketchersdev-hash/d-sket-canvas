import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { ReportOutputType } from './generate-report.dto';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const ReportPreviewQuerySchema = z.object({
  outputType: z.nativeEnum(ReportOutputType).default(ReportOutputType.SUMMARY).optional(),
});

export const ReportPreviewSchema = z.object({
  serializedCanvas: z.string(),
  estimatedCredits: z.number(),
  nodeCount: z.number(),
  edgeCount: z.number(),
  truncated: z.boolean(),
  includedNodeCount: z.number(),
});

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export class ReportPreviewQueryDto extends createZodDto(ReportPreviewQuerySchema) {}

export class ReportPreviewDto {
  serializedCanvas!: string;
  estimatedCredits!: number;
  nodeCount!: number;
  edgeCount!: number;
  truncated!: boolean;
  includedNodeCount!: number;
}
