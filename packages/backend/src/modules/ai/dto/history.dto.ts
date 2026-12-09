import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { GenerationTaskStatus } from './generate-response.dto';
import { DiagramType } from './generate-canvas.dto';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum HistorySortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export const HistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(GenerationTaskStatus).optional(),
  diagramType: z.nativeEnum(DiagramType).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  sortOrder: z.nativeEnum(HistorySortOrder).default(HistorySortOrder.DESC),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class HistoryQueryDto extends createZodDto(HistoryQuerySchema) {}

// ─── Response DTOs (no validation) ───────────────────────────────────────────

export class GenerationHistoryItemDto {
  @Expose() taskId: string;
  @Expose() prompt: string;
  @Expose() diagramType: DiagramType;
  @Expose() status: GenerationTaskStatus;
  @Expose() creditsUsed: number;
  @Expose() canvasId?: string | undefined;
  @Expose() canvasName?: string | undefined;
  @Expose() thumbnailUrl?: string | undefined;
  @Expose() nodeCount?: number | undefined;
  @Expose() edgeCount?: number | undefined;
  @Expose() errorMessage?: string | undefined;
  @Expose() createdAt: Date;
  @Expose() completedAt?: Date | undefined;
  @Expose() durationMs?: number | undefined;
}

export class PaginationMetaDto {
  @Expose() page: number;
  @Expose() limit: number;
  @Expose() total: number;
  @Expose() totalPages: number;
  @Expose() hasNext: boolean;
  @Expose() hasPrevious: boolean;
}

export class GenerationHistoryDto {
  @Expose() @Type(() => GenerationHistoryItemDto) items: GenerationHistoryItemDto[];
  @Expose() @Type(() => PaginationMetaDto) meta: PaginationMetaDto;
  @Expose() totalCreditsUsed: number;
  @Expose() totalGenerations: number;
}
