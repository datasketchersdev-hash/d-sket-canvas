/**
 * History Query DTO
 *
 * Query parameters for fetching canvas history with pagination and filtering.
 */

import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const HistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  userId: z.string().uuid().optional(),
  startDate: z.string().datetime({ offset: true }).optional(),
  endDate: z.string().datetime({ offset: true }).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

/**
 * DTO for querying canvas history
 */
export class HistoryQueryDto extends createZodDto(HistoryQuerySchema) {}
