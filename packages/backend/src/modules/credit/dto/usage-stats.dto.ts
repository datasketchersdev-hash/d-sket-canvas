import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { DiagramType } from '../../ai/dto/generate-canvas.dto';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum UsagePeriod {
  DAY = 'day',
  WEEK = 'week',
  MONTH = 'month',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export const UsageQuerySchema = z.object({
  period: z.nativeEnum(UsagePeriod).default(UsagePeriod.MONTH),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class UsageQueryDto extends createZodDto(UsageQuerySchema) {}

// ─── Response DTOs (no validation) ───────────────────────────────────────────

export class UsageByDiagramTypeDto {
  @Expose() diagramType: DiagramType;
  @Expose() count: number;
  @Expose() creditsUsed: number;
  @Expose() percentage: number;
}

export class DailyUsageDto {
  @Expose() date: string;
  @Expose() creditsUsed: number;
  @Expose() generationCount: number;
}

export class UsageOverviewDto {
  @Expose() totalCreditsUsed: number;
  @Expose() totalGenerations: number;
  @Expose() successfulGenerations: number;
  @Expose() failedGenerations: number;
  @Expose() successRate: number;
  @Expose() averageCreditsPerGeneration: number;
  @Expose() averageGenerationTimeSeconds: number;
}

export class UsageTrendDto {
  @Expose() currentPeriod: number;
  @Expose() previousPeriod: number;
  @Expose() percentageChange: number;
  @Expose() trend: 'up' | 'down' | 'stable';
}

export class MostUsedTemplateDto {
  @Expose() templateId: string;
  @Expose() templateName: string;
  @Expose() usageCount: number;
}

export class UsageStatsDto {
  @Expose() userId: string;
  @Expose() period: UsagePeriod;
  @Expose() periodStart: Date;
  @Expose() periodEnd: Date;
  @Expose() @Type(() => UsageOverviewDto) overview: UsageOverviewDto;
  @Expose() @Type(() => UsageByDiagramTypeDto) byDiagramType: UsageByDiagramTypeDto[];
  @Expose() @Type(() => DailyUsageDto) dailyUsage: DailyUsageDto[];
  @Expose() @Type(() => UsageTrendDto) trend: UsageTrendDto;
  @Expose() @Type(() => MostUsedTemplateDto) mostUsedTemplates?: MostUsedTemplateDto[];
  @Expose() generatedAt: Date;
}
