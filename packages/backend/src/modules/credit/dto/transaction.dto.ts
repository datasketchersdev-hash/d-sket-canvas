import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { Expose, Type } from 'class-transformer';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum TransactionType {
  DEDUCTION = 'deduction',
  ADDITION = 'addition',
  PURCHASE = 'purchase',
  REFUND = 'refund',
  SUBSCRIPTION = 'subscription',
  BONUS = 'bonus',
  EXPIRED = 'expired',
}

export enum TransactionSortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

// ─── Schema ───────────────────────────────────────────────────────────────────

export const TransactionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  type: z.nativeEnum(TransactionType).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  sortOrder: z.nativeEnum(TransactionSortOrder).optional(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class TransactionQueryDto extends createZodDto(TransactionQuerySchema) {}

// ─── Response DTOs (no validation) ───────────────────────────────────────────

export class CreditTransactionDto {
  @Expose()
  id: string;

  @Expose()
  userId: string;

  @Expose()
  type: TransactionType;

  @Expose()
  amount: number;

  @Expose()
  balanceAfter: number;

  @Expose()
  reason: string;

  @Expose()
  metadata?: Record<string, unknown> | undefined;

  @Expose()
  referenceId?: string | undefined;

  @Expose()
  referenceType?: string | undefined;

  @Expose()
  createdAt: Date;
}

export class TransactionPaginationDto {
  @Expose() page: number;
  @Expose() limit: number;
  @Expose() total: number;
  @Expose() totalPages: number;
  @Expose() hasNext: boolean;
  @Expose() hasPrevious: boolean;
}

export class TransactionSummaryDto {
  @Expose() totalAdded: number;
  @Expose() totalDeducted: number;
  @Expose() netChange: number;
  @Expose() transactionCount: number;
}

export class TransactionListDto {
  @Expose()
  @Type(() => CreditTransactionDto)
  transactions: CreditTransactionDto[];

  @Expose()
  @Type(() => TransactionPaginationDto)
  meta: TransactionPaginationDto;

  @Expose()
  @Type(() => TransactionSummaryDto)
  summary: TransactionSummaryDto;
}
