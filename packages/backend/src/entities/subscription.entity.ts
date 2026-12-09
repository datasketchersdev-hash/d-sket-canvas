import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';
import { Payment } from './payment.entity';
import type { SubscriptionPlan } from './subscription-plan.entity';

/**
 * Billing interval enum
 * Defined here to avoid circular dependency with SubscriptionPlan
 */
export enum BillingInterval {
  MONTHLY = 'monthly',
  YEARLY = 'yearly',
}

/**
 * Subscription status enum
 */
export enum SubscriptionStatus {
  /** Subscription is active and valid */
  ACTIVE = 'active',
  /** Trial period (for plans with trial) */
  TRIALING = 'trialing',
  /** Payment failed, grace period */
  PAST_DUE = 'past_due',
  /** User cancelled, active until period end */
  CANCELED = 'canceled',
  /** Subscription ended (period expired or immediate cancel) */
  EXPIRED = 'expired',
  /** Paused by user or admin */
  PAUSED = 'paused',
}

/**
 * Cancellation reason enum
 */
export enum CancellationReason {
  USER_REQUESTED = 'user_requested',
  PAYMENT_FAILED = 'payment_failed',
  ADMIN_ACTION = 'admin_action',
  PLAN_DISCONTINUED = 'plan_discontinued',
  ACCOUNT_DELETED = 'account_deleted',
  DOWNGRADE = 'downgrade',
}

/**
 * Pending plan change info
 */
export interface PendingPlanChange {
  newPlanType: string;
  newBillingInterval: string;
  effectiveDate: string;
}

/**
 * Subscription metadata interface
 */
export interface SubscriptionMetadata {
  /** TossPayments billing key for recurring payments */
  billingKey?: string;
  /** Last 4 digits of payment card */
  cardLast4?: string;
  /** Card brand (visa, mastercard, etc.) */
  cardBrand?: string;
  /** Promo code applied */
  promoCode?: string;
  /** Discount percentage */
  discountPercent?: number;
  /** Referrer user ID */
  referrerId?: string;
  /** Additional notes */
  notes?: string;
  /** Pending plan change (for scheduled downgrades) */
  pendingPlanChange?: PendingPlanChange;
  /** User feedback on cancellation */
  cancellationFeedback?: string;
}

/**
 * Subscription entity tracking user subscription lifecycle
 *
 * This entity manages the subscription state including:
 * - Current plan and billing interval
 * - Status tracking (active, canceled, expired)
 * - Billing cycle dates
 * - Cancellation tracking
 *
 * @remarks
 * - Each user can have one active subscription at a time
 * - Historical subscriptions are kept for audit
 * - Credits are granted on currentPeriodStart
 */
@Entity('subscriptions')
@Index(['userId', 'status'])
@Index(['status'])
@Index(['currentPeriodEnd'])
@Index(['externalSubscriptionId'])
@Index('idx_subscriptions_plan_id', ['planId'])
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column('uuid')
  planId: string;

  @ManyToOne('SubscriptionPlan', 'subscriptions')
  @JoinColumn({ name: 'planId' })
  plan: SubscriptionPlan;

  /**
   * Current subscription status
   */
  @Column({ type: 'enum', enum: SubscriptionStatus, default: SubscriptionStatus.ACTIVE })
  status: SubscriptionStatus;

  /**
   * Billing interval (monthly or yearly)
   */
  @Column({ type: 'enum', enum: BillingInterval, default: BillingInterval.MONTHLY })
  billingInterval: BillingInterval;

  /**
   * Start of current billing period
   */
  @Column('timestamp with time zone')
  currentPeriodStart: Date;

  /**
   * End of current billing period
   */
  @Column('timestamp with time zone')
  currentPeriodEnd: Date;

  /**
   * Whether subscription will auto-renew
   */
  @Column('boolean', { default: true })
  autoRenew: boolean;

  /**
   * Timestamp when subscription was cancelled (null if not cancelled)
   */
  @Column('timestamp with time zone', { nullable: true })
  canceledAt: Date | null;

  /**
   * When subscription will actually end (for cancelled subscriptions)
   */
  @Column('timestamp with time zone', { nullable: true })
  cancelAt: Date | null;

  /**
   * Reason for cancellation
   */
  @Column({ type: 'enum', enum: CancellationReason, nullable: true })
  cancellationReason: CancellationReason | null;

  /**
   * Trial period end (null if no trial)
   */
  @Column('timestamp with time zone', { nullable: true })
  trialEnd: Date | null;

  /**
   * External subscription ID (TossPayments)
   */
  @Column('varchar', { length: 255, nullable: true })
  externalSubscriptionId: string | null;

  /**
   * Additional subscription metadata
   */
  @Column('jsonb', { nullable: true })
  metadata: SubscriptionMetadata | null;

  /**
   * Payments associated with this subscription
   */
  @OneToMany(() => Payment, payment => payment.subscription)
  payments: Payment[];

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;
}
