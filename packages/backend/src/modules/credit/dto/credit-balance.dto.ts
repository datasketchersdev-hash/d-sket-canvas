import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';

// ─── Schemas ─────────────────────────────────────────────────────────────────

const CreditTierSchema = z.object({
  name: z.string(),
  monthlyLimit: z.number(),
  usedThisMonth: z.number(),
  remainingThisMonth: z.number(),
  nextTier: z.string().optional(),
});

const CreditBalanceSummarySchema = z.object({
  total: z.number(),
  fromSubscription: z.number(),
  purchased: z.number(),
  bonus: z.number(),
});

export const CreditBalanceSchema = z.object({
  userId: z.string(),
  balance: z.number(),
  summary: CreditBalanceSummarySchema,
  tier: CreditTierSchema,
  isLowBalance: z.boolean(),
  lowBalanceThreshold: z.number(),
  expiringCredits: z.number().optional(),
  expirationDate: z.date().optional(),
  lastUpdated: z.date(),
});

// ─── Response DTOs (plain classes with @Expose for class-transformer) ─────────

/**
 * Credit tier information
 */
export class CreditTierDto {
  @Expose() name: string;
  @Expose() monthlyLimit: number;
  @Expose() usedThisMonth: number;
  @Expose() remainingThisMonth: number;
  @Expose() nextTier?: string | undefined;
}

/**
 * Credit balance summary
 */
export class CreditBalanceSummaryDto {
  @Expose() total: number;
  @Expose() fromSubscription: number;
  @Expose() purchased: number;
  @Expose() bonus: number;
}

/**
 * Credit Balance DTO
 * Full credit balance information for a user
 */
export class CreditBalanceDto {
  @Expose() userId: string;
  @Expose() balance: number;
  @Expose() @Type(() => CreditBalanceSummaryDto) summary: CreditBalanceSummaryDto;
  @Expose() @Type(() => CreditTierDto) tier: CreditTierDto;
  @Expose() isLowBalance: boolean;
  @Expose() lowBalanceThreshold: number;
  @Expose() expiringCredits?: number | undefined;
  @Expose() expirationDate?: Date | undefined;
  @Expose() lastUpdated: Date;
}
