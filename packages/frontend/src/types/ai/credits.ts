/**
 * AI Credits Types — credit balance, transactions, estimates
 */

import type { DiagramType, DiagramStyle, DetailLevel } from './generation';

/**
 * Credit tier information (matches backend CreditTierDto)
 */
export interface CreditTier {
  name: string;
  monthlyLimit: number;
  usedThisMonth: number;
  remainingThisMonth: number;
  nextTier?: string;
}

/**
 * Credit balance summary (matches backend CreditBalanceSummaryDto)
 */
export interface CreditBalanceSummary {
  total: number;
  fromSubscription: number;
  purchased: number;
  bonus: number;
}

/**
 * Credit balance information (matches backend CreditBalanceDto)
 */
export interface CreditBalance {
  userId: string;
  balance: number;
  summary: CreditBalanceSummary;
  tier: CreditTier;
  isLowBalance: boolean;
  lowBalanceThreshold: number;
  expiringCredits?: number;
  expirationDate?: string;
  lastUpdated: string;
}

/**
 * Credit estimate request
 */
export interface EstimateRequest {
  diagramType: DiagramType;
  style?: DiagramStyle;
  maxNodes?: number;
  promptLength?: number;
  detailLevel?: DetailLevel;
}

/**
 * Credit cost breakdown
 * Aligned with backend CreditBreakdownDto
 */
export interface CreditBreakdown {
  baseCost: number;
  complexityCost: number;
  styleCost?: number;
  total: number;
}

/**
 * Credit estimate response
 * Aligned with backend CreditEstimateDto
 */
export interface CreditEstimate {
  estimatedCredits: number;
  breakdown: CreditBreakdown;
  estimatedTimeSeconds: number;
  currentBalance: number;
  balanceAfter: number;
  hasSufficientCredits: boolean;
}

/**
 * Transaction type
 * Matches backend TransactionType enum (case-insensitive for API compatibility)
 */
export type TransactionType =
  | 'purchase'    // PURCHASE in backend
  | 'usage'       // Not in backend (legacy)
  | 'refund'      // REFUND in backend
  | 'bonus'       // BONUS in backend
  | 'deduction'   // DEDUCTION in backend
  | 'addition'    // ADDITION in backend
  | 'subscription' // SUBSCRIPTION in backend
  | 'expired';    // EXPIRED in backend

/**
 * Credit transaction (matches backend CreditTransactionDto)
 */
export interface CreditTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  balanceAfter: number; // Backend uses balanceAfter instead of balance
  reason: string; // Backend uses reason instead of description
  metadata?: Record<string, unknown>;
  referenceId?: string; // Related reference ID (canvas ID, task ID, etc.)
  referenceType?: string; // Type of reference (e.g., 'generation_task')
  createdAt: string;
}

/**
 * Transaction query parameters
 */
export interface TransactionParams {
  page?: number;
  limit?: number;
  type?: TransactionType;
}

/**
 * Transaction pagination metadata (matches backend TransactionPaginationDto)
 */
export interface TransactionPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

/**
 * Transaction summary (matches backend TransactionSummaryDto)
 */
export interface TransactionSummary {
  totalAdded: number;
  totalDeducted: number;
  netChange: number;
  transactionCount: number;
}

/**
 * Transaction list response (matches backend TransactionListDto)
 */
export interface TransactionList {
  transactions: CreditTransaction[];
  meta: TransactionPagination;
  summary: TransactionSummary;
}

/**
 * Credit purchase payload
 */
export interface CreditPurchasePayload {
  amount: number;
  paymentMethodId?: string;
}
