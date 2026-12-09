import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsUUID,
  IsString,
  IsInt,
  IsUrl,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaymentStatus, PaymentType, PaymentMethod } from '../../../entities';

/**
 * Initiate payment DTO
 */
export class InitiatePaymentDto {
  @ApiProperty({ enum: PaymentType, description: 'Payment type' })
  @IsEnum(PaymentType)
  type: PaymentType;

  @ApiProperty({ description: 'Amount in KRW' })
  @IsInt()
  @Min(1000) // Minimum 1,000 KRW
  amount: number;

  @ApiPropertyOptional({ description: 'Subscription ID for subscription payments' })
  @IsUUID()
  @IsOptional()
  subscriptionId?: string | undefined;

  @ApiPropertyOptional({ description: 'Number of credits to purchase (for credit_purchase type)' })
  @IsInt()
  @Min(100)
  @IsOptional()
  credits?: number;

  @ApiPropertyOptional({ description: 'Success redirect URL' })
  @IsUrl()
  @IsOptional()
  successUrl?: string;

  @ApiPropertyOptional({ description: 'Failure redirect URL' })
  @IsUrl()
  @IsOptional()
  failUrl?: string;
}

/**
 * Verify payment DTO (from TossPayments callback)
 */
export class VerifyPaymentDto {
  @ApiProperty({ description: 'TossPayments payment key' })
  @IsString()
  paymentKey: string;

  @ApiProperty({ description: 'Our order ID' })
  @IsString()
  orderId: string;

  @ApiProperty({ description: 'Payment amount' })
  @IsInt()
  @Min(1)
  amount: number;
}

/**
 * TossPayments webhook DTO
 */
export class TossPaymentWebhookDto {
  @ApiProperty({ description: 'Event type' })
  @IsString()
  eventType: string;

  @ApiProperty({ description: 'Webhook data' })
  data: Record<string, unknown>;
}

/**
 * Refund request DTO
 */
export class RefundRequestDto {
  @ApiProperty({ description: 'Payment ID to refund' })
  @IsUUID()
  paymentId: string;

  @ApiPropertyOptional({ description: 'Partial refund amount (full if not specified)' })
  @IsInt()
  @Min(1)
  @IsOptional()
  amount?: number;

  @ApiProperty({ description: 'Refund reason' })
  @IsString()
  reason: string;
}

/**
 * Payment response DTO
 */
export class PaymentDto {
  @ApiProperty({ description: 'Payment ID' })
  id: string;

  @ApiProperty({ description: 'User ID' })
  userId: string;

  @ApiPropertyOptional({ description: 'Subscription ID' })
  subscriptionId?: string | undefined;

  @ApiProperty({ enum: PaymentType, description: 'Payment type' })
  type: PaymentType;

  @ApiProperty({ enum: PaymentStatus, description: 'Payment status' })
  status: PaymentStatus;

  @ApiPropertyOptional({ enum: PaymentMethod, description: 'Payment method' })
  method?: PaymentMethod | undefined;

  @ApiProperty({ description: 'Payment amount in KRW' })
  amount: number;

  @ApiProperty({ description: 'Currency code' })
  currency: string;

  @ApiProperty({ description: 'Refunded amount' })
  refundedAmount: number;

  @ApiProperty({ description: 'Payment description' })
  description: string;

  @ApiPropertyOptional({ description: 'External payment ID' })
  externalPaymentId?: string | undefined;

  @ApiPropertyOptional({ description: 'Receipt URL' })
  receiptUrl?: string | undefined;

  @ApiProperty({ description: 'Payment gateway' })
  gateway: string;

  @ApiPropertyOptional({ description: 'Completed at' })
  completedAt?: Date | undefined;

  @ApiPropertyOptional({ description: 'Failed at' })
  failedAt?: Date | undefined;

  @ApiPropertyOptional({ description: 'Refunded at' })
  refundedAt?: Date | undefined;

  @ApiProperty({ description: 'Created at' })
  createdAt: Date;
}

/**
 * Payment initiation response
 */
export class PaymentInitiationResponse {
  @ApiProperty({ description: 'Our payment ID' })
  paymentId: string;

  @ApiProperty({ description: 'Order ID for TossPayments' })
  orderId: string;

  @ApiProperty({
    description: 'TossPayments checkout URL (null — use JS SDK instead)',
    nullable: true,
  })
  checkoutUrl: string | null;

  @ApiProperty({ description: 'Amount' })
  amount: number;

  @ApiProperty({ description: 'Order name/description' })
  orderName: string;
}

/**
 * Payment verification response
 */
export class PaymentVerificationResponse {
  @ApiProperty({ description: 'Payment details' })
  @ValidateNested()
  @Type(() => PaymentDto)
  payment: PaymentDto;

  @ApiProperty({ description: 'Verification success' })
  success: boolean;

  @ApiPropertyOptional({ description: 'Credits added (for credit purchases)' })
  creditsAdded?: number | undefined;
}

/**
 * Query payments DTO
 */
export class QueryPaymentsDto {
  @ApiPropertyOptional({ enum: PaymentStatus, description: 'Filter by status' })
  @IsEnum(PaymentStatus)
  @IsOptional()
  status?: PaymentStatus;

  @ApiPropertyOptional({ enum: PaymentType, description: 'Filter by type' })
  @IsEnum(PaymentType)
  @IsOptional()
  type?: PaymentType;

  @ApiPropertyOptional({ description: 'Start date filter' })
  @IsString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date filter' })
  @IsString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: 'Items per page', default: 20 })
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;
}

/**
 * Payment list response DTO
 */
export class PaymentListDto {
  @ApiProperty({ type: [PaymentDto], description: 'Payments' })
  items: PaymentDto[];

  @ApiProperty({ description: 'Total items' })
  total: number;

  @ApiProperty({ description: 'Total amount' })
  totalAmount: number;

  @ApiProperty({ description: 'Current page' })
  page: number;

  @ApiProperty({ description: 'Items per page' })
  limit: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages: number;
}

/**
 * Billing summary response
 */
export class BillingSummaryDto {
  @ApiProperty({ description: 'Total spent (all time)' })
  totalSpent: number;

  @ApiProperty({ description: 'Spent this month' })
  thisMonthSpent: number;

  @ApiProperty({ description: 'Number of payments' })
  paymentCount: number;

  @ApiPropertyOptional({ description: 'Next billing date' })
  nextBillingDate?: Date | undefined;

  @ApiPropertyOptional({ description: 'Next billing amount' })
  nextBillingAmount?: number | undefined;

  @ApiProperty({ description: 'Recent payments' })
  @ValidateNested({ each: true })
  @Type(() => PaymentDto)
  recentPayments: PaymentDto[];
}

/**
 * Credit package for purchase
 */
export class CreditPackageDto {
  @ApiProperty({ description: 'Package ID' })
  id: string;

  @ApiProperty({ description: 'Number of credits' })
  credits: number;

  @ApiProperty({ description: 'Price in KRW' })
  priceKrw: number;

  @ApiProperty({ description: 'Bonus credits (if any)' })
  bonusCredits: number;

  @ApiPropertyOptional({ description: 'Package description' })
  description?: string | undefined;

  @ApiProperty({ description: 'Is popular package' })
  isPopular: boolean;
}

/**
 * Available credit packages
 */
export const CREDIT_PACKAGES: CreditPackageDto[] = [
  {
    id: 'credits-100',
    credits: 100,
    priceKrw: 9900,
    bonusCredits: 0,
    description: 'Basic',
    isPopular: false,
  },
  {
    id: 'credits-500',
    credits: 500,
    priceKrw: 39900,
    bonusCredits: 50,
    description: 'Popular',
    isPopular: true,
  },
  {
    id: 'credits-1000',
    credits: 1000,
    priceKrw: 69900,
    bonusCredits: 150,
    description: 'Best Value',
    isPopular: false,
  },
  {
    id: 'credits-5000',
    credits: 5000,
    priceKrw: 299000,
    bonusCredits: 1000,
    description: 'Enterprise',
    isPopular: false,
  },
];
