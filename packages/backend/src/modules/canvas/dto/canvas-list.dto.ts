import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { CanvasListItemDto } from './canvas-response.dto';
import { CanvasEdge, CanvasNode } from '../../../entities/canvas.entity';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const PaginationMetaSchema = z.object({
  page: z.number(),
  limit: z.number(),
  total: z.number(),
  totalPages: z.number(),
  hasNextPage: z.boolean(),
  hasPrevPage: z.boolean(),
});

export const JsonCanvasExportSchema = z.object({
  nodes: z.array(z.any()),
  edges: z.array(z.any()),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Pagination Meta DTO
 * Contains pagination metadata for list responses
 */
export class PaginationMetaDto {
  @Expose() page: number;
  @Expose() limit: number;
  @Expose() total: number;
  @Expose() totalPages: number;
  @Expose() hasNextPage: boolean;
  @Expose() hasPrevPage: boolean;
}

/**
 * Canvas List Response DTO
 * Paginated list of canvases with metadata
 */
export class CanvasListDto {
  @Expose()
  @Type(() => CanvasListItemDto)
  items: CanvasListItemDto[];

  @Expose()
  @Type(() => PaginationMetaDto)
  meta: PaginationMetaDto;

  /**
   * Create a CanvasListDto from raw data
   */
  static create(
    items: CanvasListItemDto[],
    total: number,
    page: number,
    limit: number,
  ): CanvasListDto {
    const totalPages = Math.ceil(total / limit);

    const result = new CanvasListDto();
    result.items = items;
    result.meta = {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    };

    return result;
  }
}

/**
 * JSON Canvas Export DTO
 * Format for exporting canvas in JSON Canvas 1.0 spec format
 */
export class JsonCanvasExportDto {
  @Expose() nodes: CanvasNode[];
  @Expose() edges: CanvasEdge[];
}
