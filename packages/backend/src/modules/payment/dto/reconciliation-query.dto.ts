import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const ReconciliationQuerySchema = z.object({
  startDate: z.string().date({ message: 'startDate must be a valid date string (YYYY-MM-DD)' }),
  endDate: z.string().date({ message: 'endDate must be a valid date string (YYYY-MM-DD)' }),
  userId: z.string().uuid().optional(),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class ReconciliationQueryDto extends createZodDto(ReconciliationQuerySchema) {}
