import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum ReportOutputType {
  SUMMARY = 'summary',
  ACTION_ITEMS = 'action_items',
  MINUTES = 'minutes',
  FULL_REPORT = 'full_report',
}

export enum ReportLanguage {
  KO = 'ko',
  EN = 'en',
  JA = 'ja',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export const GenerateReportSchema = z.object({
  outputType: z.nativeEnum(ReportOutputType).default(ReportOutputType.SUMMARY),
  context: z.string().max(500).optional(),
  language: z.nativeEnum(ReportLanguage).default(ReportLanguage.KO).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class GenerateReportDto extends createZodDto(GenerateReportSchema) {}

// ─── Response DTO ─────────────────────────────────────────────────────────────

export class GenerateReportResponseDto {
  content!: string;
  creditsUsed!: number;
  serializedCanvas!: string;
  truncated!: boolean;
  includedNodeCount!: number;
  metadata!: {
    nodeCount: number; edgeCount: number; outputType: string; language: string;
    inputTokens: number; outputTokens: number; durationMs: number; provider: 'claude' | 'openai';
  };
}
