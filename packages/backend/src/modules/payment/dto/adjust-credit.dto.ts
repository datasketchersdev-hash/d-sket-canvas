import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const MAX_ADJUSTMENT = 100_000;
const MIN_ADJUSTMENT = -100_000;

// ─── Schema ───────────────────────────────────────────────────────────────────

export const AdjustCreditSchema = z.object({
  userId: z.string().uuid(),
  amount: z.number().int().min(MIN_ADJUSTMENT).max(MAX_ADJUSTMENT),
  reason: z.string().min(1),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class AdjustCreditDto extends createZodDto(AdjustCreditSchema) {}
