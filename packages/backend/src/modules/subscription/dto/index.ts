import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsBoolean, IsString, IsInt, Min, Max, IsIn } from 'class-validator';
import {
  PlanType,
  BillingInterval,
  SubscriptionStatus,
  type PlanFeatures,
} from '../../../entities';

/**
 * Subscription plan response DTO
 */
export class SubscriptionPlanDto {
  @ApiProperty({ description: 'Plan ID' })
  id: string;

  @ApiProperty({ enum: PlanType, description: 'Plan type' })
  type: PlanType;

  @ApiProperty({ description: 'Plan name' })
  name: string;

  @ApiPropertyOptional({ description: 'Plan description' })
  description?: string | undefined;

  @ApiProperty({ description: 'Monthly price in KRW' })
  monthlyPriceKrw: number;

  @ApiProperty({ description: 'Yearly price in KRW' })
  yearlyPriceKrw: number;

  @ApiProperty({ description: 'Monthly credit allocation' })
  monthlyCredits: number;

  @ApiProperty({ description: 'Plan features' })
  features: PlanFeatures;

  @ApiProperty({ description: 'Is plan currently available' })
  isActive: boolean;
}

/**
 * Current subscription response DTO
 */
export class SubscriptionDto {
  @ApiProperty({ description: 'Subscription ID' })
  id: string;

  @ApiProperty({ description: 'User ID' })
  userId: string;

  @ApiProperty({ description: 'Plan details' })
  plan: SubscriptionPlanDto;

  @ApiProperty({
    enum: SubscriptionStatus,
    description:
      'Subscription status. ' +
      'TRIALING = 무료 체험 중 (trialEnd까지 Pro 기능 사용 가능); ' +
      'ACTIVE = 정상 유료 구독; ' +
      'CANCELLED = 해지 예약 (currentPeriodEnd까지 사용 가능); ' +
      'EXPIRED = 만료.',
  })
  status: SubscriptionStatus;

  @ApiProperty({ enum: BillingInterval, description: 'Billing interval' })
  billingInterval: BillingInterval;

  @ApiProperty({ description: 'Current period start date' })
  currentPeriodStart: Date;

  @ApiProperty({ description: 'Current period end date' })
  currentPeriodEnd: Date;

  @ApiProperty({ description: 'Auto-renewal enabled' })
  autoRenew: boolean;

  @ApiPropertyOptional({ description: 'Cancellation date' })
  canceledAt?: Date | undefined;

  @ApiPropertyOptional({ description: 'Scheduled cancellation date' })
  cancelAt?: Date | undefined;

  @ApiPropertyOptional({
    description:
      'Trial end date (ISO 8601). status=TRIALING일 때만 존재. ' +
      'FE에서 남은 기간 계산: Math.ceil((new Date(trialEnd) - Date.now()) / 86400000)',
    example: '2026-04-12T00:00:00.000Z',
  })
  trialEnd?: Date | undefined;

  @ApiProperty({ description: 'Created at' })
  createdAt: Date;
}

/**
 * Create subscription DTO
 */
export class CreateSubscriptionDto {
  @ApiProperty({ enum: PlanType, description: 'Plan type to subscribe to' })
  @IsEnum(PlanType)
  planType: PlanType;

  @ApiPropertyOptional({
    enum: BillingInterval,
    description: 'Billing interval',
    default: 'monthly',
  })
  @IsEnum(BillingInterval)
  @IsOptional()
  billingInterval?: BillingInterval;

  @ApiPropertyOptional({ description: 'Promo code' })
  @IsString()
  @IsOptional()
  promoCode?: string;

  @ApiPropertyOptional({ description: 'Trial period in days (default: 14)', default: 14 })
  @IsInt()
  @Min(0)
  @Max(90)
  @IsOptional()
  trialDays?: number;

  @ApiPropertyOptional({ description: 'Start as trial (skip payment)', default: false })
  @IsBoolean()
  @IsOptional()
  trial?: boolean;
}

/**
 * Change subscription plan DTO
 */
export class ChangePlanDto {
  @ApiProperty({ enum: PlanType, description: 'New plan type' })
  @IsEnum(PlanType)
  newPlanType: PlanType;

  @ApiPropertyOptional({ enum: BillingInterval, description: 'New billing interval' })
  @IsEnum(BillingInterval)
  @IsOptional()
  billingInterval?: BillingInterval;

  @ApiPropertyOptional({ description: 'Apply immediately or at period end', default: false })
  @IsBoolean()
  @IsOptional()
  immediate?: boolean;
}

/**
 * Cancel subscription DTO
 */
export class CancelSubscriptionDto {
  @ApiPropertyOptional({ description: 'Cancel immediately or at period end', default: false })
  @IsBoolean()
  @IsOptional()
  immediate?: boolean;

  @ApiPropertyOptional({ description: 'Cancellation reason' })
  @IsString()
  @IsOptional()
  reason?: string;
}

/**
 * Update subscription DTO
 */
export class UpdateSubscriptionDto {
  @ApiPropertyOptional({ description: 'Enable/disable auto-renewal' })
  @IsBoolean()
  @IsOptional()
  autoRenew?: boolean;
}

/**
 * Plans list response DTO
 */
export class BetaAccessPolicyDto {
  @ApiProperty({ description: 'Free transcription minutes' })
  standardMinutes: number;

  @ApiProperty({ description: 'Transcription minutes after a valid coupon replaces the free pass' })
  couponMinutes: number;

  @ApiProperty({ description: 'Number of days each pass is valid' })
  validityDays: number;
}

export class PlansListDto {
  @ApiProperty({ type: [SubscriptionPlanDto], description: 'Available plans' })
  plans: SubscriptionPlanDto[];

  @ApiProperty({ description: 'Whether checkout is available in this environment' })
  paymentsEnabled: boolean;

  @ApiProperty({ type: BetaAccessPolicyDto, nullable: true })
  betaAccess: BetaAccessPolicyDto | null;
}

/**
 * Subscription with usage stats DTO
 */
export class SubscriptionWithUsageDto extends SubscriptionDto {
  @ApiProperty({ description: 'Credits used this period' })
  creditsUsed: number;

  @ApiProperty({ description: 'Credits remaining' })
  creditsRemaining: number;

  @ApiProperty({ description: 'Monthly credit limit' })
  monthlyLimit: number;

  @ApiProperty({ description: 'Usage percentage' })
  usagePercent: number;

  @ApiProperty({ description: 'Days until renewal' })
  daysUntilRenewal: number;
}

/**
 * Query subscriptions DTO
 */
export class QuerySubscriptionsDto {
  @ApiPropertyOptional({ enum: SubscriptionStatus, description: 'Filter by status' })
  @IsEnum(SubscriptionStatus)
  @IsOptional()
  status?: SubscriptionStatus;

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
 * Start trial DTO
 */
export class StartTrialDto {
  @ApiPropertyOptional({
    description: 'Trial duration in days (7 or 14)',
    enum: [7, 14],
    default: 14,
  })
  @IsInt()
  @IsIn([7, 14])
  @IsOptional()
  trialDays?: number;
}

/**
 * Trial status response DTO
 */
export class TrialStatusDto {
  @ApiProperty({ description: 'Whether the user can start a free trial' })
  canStartTrial: boolean;

  @ApiPropertyOptional({
    description: 'Reason when canStartTrial is false',
    enum: ['already_subscribed', 'trial_active', 'trial_used'],
  })
  reason?: 'already_subscribed' | 'trial_active' | 'trial_used' | undefined;

  @ApiPropertyOptional({
    description: 'Trial duration in days (present when canStartTrial is true)',
  })
  trialDays?: number | undefined;

  @ApiPropertyOptional({ description: 'Trial end date (present when trial is active)' })
  trialEnd?: Date | undefined;

  @ApiPropertyOptional({ description: 'Days remaining in trial (present when trial is active)' })
  daysRemaining?: number | undefined;
}

/**
 * Subscription history response DTO
 */
export class SubscriptionHistoryDto {
  @ApiProperty({ type: [SubscriptionDto], description: 'Subscription history' })
  items: SubscriptionDto[];

  @ApiProperty({ description: 'Total items' })
  total: number;

  @ApiProperty({ description: 'Current page' })
  page: number;

  @ApiProperty({ description: 'Items per page' })
  limit: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages: number;
}
