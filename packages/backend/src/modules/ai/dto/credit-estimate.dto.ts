import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';
import { DiagramType, DiagramStyle } from './generate-canvas.dto';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const EstimateCreditsSchema = z.object({
  diagramType: z.nativeEnum(DiagramType, { message: 'Invalid diagram type' }),
  style: z.nativeEnum(DiagramStyle).optional(),
  maxNodes: z.coerce.number().int().min(5).max(100).optional(),
  promptLength: z.coerce.number().int().min(0).max(10000).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class EstimateCreditsDto extends createZodDto(EstimateCreditsSchema) {}

// ─── Response DTOs (no validation) ───────────────────────────────────────────

export class CreditBreakdownDto {
  @Expose() baseCost: number;
  @Expose() complexityCost: number;
  @Expose() styleCost?: number;
  @Expose() promptLengthCost?: number;
  @Expose() total: number;
}

export class CreditEstimateDto {
  @Expose() estimatedCredits: number;
  @Expose() @Type(() => CreditBreakdownDto) breakdown: CreditBreakdownDto;
  @Expose() estimatedTimeSeconds: number;
  @Expose() currentBalance: number;
  @Expose() balanceAfter: number;
  @Expose() hasSufficientCredits: boolean;
}
