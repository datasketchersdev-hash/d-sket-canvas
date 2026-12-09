import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  VersionColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Check,
} from 'typeorm';
import { User } from './user.entity';
import { Subscription } from './subscription.entity';

/**
 * Payment status enum
 */
export enum PaymentStatus {
  /** Payment initiated, waiting for user action */
  PENDING = 'pending',
  /** Payment processing by gateway */
  PROCESSING = 'processing',
  /** Payment completed successfully */
  COMPLETED = 'completed',
  /** Payment failed */
  FAILED = 'failed',
  /** Payment cancelled by user */
  CANCELED = 'canceled',
  /** Payment refunded (full or partial) */
  REFUNDED = 'refunded',
  /** Payment disputed/chargeback */
  DISPUTED = 'disputed',
}

/**
 * Payment type enum
 */
export enum PaymentType {
  /** Subscription payment (recurring or one-time) */
  SUBSCRIPTION = 'subscription',
  /** One-time credit purchase */
  CREDIT_PURCHASE = 'credit_purchase',
  /** Addon purchase */
  ADDON = 'addon',
  /** Refund transaction */
  REFUND = 'refund',
}

/**
 * Payment method enum
 */
export enum PaymentMethod {
  CARD = 'card',
  BANK_TRANSFER = 'bank_transfer',
  VIRTUAL_ACCOUNT = 'virtual_account',
  MOBILE = 'mobile',
  EASY_PAY = 'easy_pay', // 카카오페이, 네이버페이 등
}

/**
 * Payment metadata interface
 */
export interface PaymentMetadata {
  /** TossPayments payment key */
  paymentKey?: string | undefined;
  /** TossPayments order ID */
  orderId?: string | undefined;
  /** Card info */
  card?:
    | {
        company: string;
        number: string; // masked
        installmentPlanMonths: number;
        isInterestFree: boolean;
      }
    | undefined;
  /** Bank transfer info */
  transfer?:
    | {
        bank: string;
        accountNumber: string; // masked
      }
    | undefined;
  /** Virtual account info */
  virtualAccount?:
    | {
        bank: string;
        accountNumber: string;
        dueDate: string;
      }
    | undefined;
  /** Easy pay info */
  easyPay?:
    | {
        provider: string; // kakao, naver, etc.
      }
    | undefined;
  /** Credits purchased (for credit_purchase type) */
  creditsPurchased?: number | undefined;
  /** Receipt URL */
  receiptUrl?: string | undefined;
  /** Failure reason */
  failureReason?: string | undefined;
  /** Failure code */
  failureCode?: string | undefined;
  /** Refund reason */
  refundReason?: string | undefined;
  /** Original payment ID (for refunds) */
  originalPaymentId?: string | undefined;
  /** Processed webhook idempotency keys (#421) */
  processedWebhookKeys?: string[] | undefined;
  /**
   * Append-only audit history (#1150).
   * Every status change and webhook event is appended here — never overwritten.
   * Entries older than 90 days or beyond the 50-entry cap are moved to
   * payment_history_archive by the nightly cron (permanently preserved).
   */
  history?: PaymentHistoryEntry[] | undefined;
}

/**
 * A single immutable event entry in metadata.history[].
 *
 * #1150: append-only — callers MUST use appendPaymentHistory() helper,
 * never splice/assign directly, to guarantee chronological ordering and
 * prevent accidental overwrites of existing entries.
 */
export interface PaymentHistoryEntry {
  /** ISO 8601 timestamp of the event */
  at: string;
  /** Event type label */
  event:
    | 'initiated'
    | 'verified'
    | 'status_changed'
    | 'webhook_received'
    | 'webhook_duplicate'
    | 'refunded'
    | 'canceled'
    | 'billing_executed'
    | 'archive_moved';
  /** Previous status (before this event) */
  from?: string;
  /** New status (after this event) */
  to?: string;
  /** Webhook idempotency key, if applicable */
  idempotencyKey?: string;
  /**
   * Sanitised snapshot of the triggering payload.
   * Sensitive fields (billingKey, cardNumber, etc.) are redacted before storage.
   */
  payload?: Record<string, unknown>;
}

/**
 * Payment entity for tracking all payment transactions
 *
 * This entity records payment information including:
 * - Subscription payments (recurring)
 * - One-time credit purchases
 * - Refunds and disputes
 *
 * @remarks
 * - Amounts are stored in KRW
 * - External IDs link to TossPayments transactions
 * - Metadata stores gateway-specific information
 */
@Entity('payments')
@Index(['userId', 'createdAt'])
@Index(['subscriptionId'])
@Index(['status'])
@Index(['externalPaymentId'], { unique: true, where: '"externalPaymentId" IS NOT NULL' })
@Index(['externalOrderId'], { where: '"externalOrderId" IS NOT NULL' }) // #436: webhook/verify lookup
@Index(['createdAt'])
@Check('"amount" >= 0')
@Check('"refundedAmount" >= 0')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column('uuid', { nullable: true })
  subscriptionId: string | null;

  @ManyToOne(() => Subscription, subscription => subscription.payments, { nullable: true })
  @JoinColumn({ name: 'subscriptionId' })
  subscription: Subscription | null;

  /**
   * Payment type
   */
  @Column({ type: 'enum', enum: PaymentType })
  type: PaymentType;

  /**
   * Payment status
   */
  @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.PENDING })
  status: PaymentStatus;

  /**
   * Payment method used
   */
  @Column({ type: 'enum', enum: PaymentMethod, nullable: true })
  method: PaymentMethod | null;

  /**
   * Payment amount in KRW
   */
  @Column('integer')
  amount: number;

  /**
   * Currency code (always KRW for now)
   */
  @Column('varchar', { length: 3, default: 'KRW' })
  currency: string;

  /**
   * Refunded amount (for partial refunds)
   */
  @Column('integer', { default: 0 })
  refundedAmount: number;

  /**
   * Payment description
   */
  @Column('varchar', { length: 500 })
  description: string;

  /**
   * External payment ID from TossPayments
   */
  @Column('varchar', { length: 255, nullable: true })
  externalPaymentId: string | null;

  /**
   * External order ID (our order reference)
   */
  @Column('varchar', { length: 255, nullable: true })
  externalOrderId: string | null;

  /**
   * Payment gateway used
   */
  @Column('varchar', { length: 50, default: 'tosspayments' })
  gateway: string;

  /**
   * Payment metadata from gateway
   */
  @Column('jsonb', { nullable: true })
  metadata: PaymentMetadata | null;

  /**
   * IP address of payment initiator
   */
  @Column('inet', { nullable: true })
  ipAddress: string | null;

  /**
   * User agent of payment initiator
   */
  @Column('text', { nullable: true })
  userAgent: string | null;

  /**
   * Timestamp when payment was completed
   */
  @Column('timestamp with time zone', { nullable: true })
  completedAt: Date | null;

  /**
   * Timestamp when payment failed
   */
  @Column('timestamp with time zone', { nullable: true })
  failedAt: Date | null;

  /**
   * Timestamp when refund was processed
   */
  @Column('timestamp with time zone', { nullable: true })
  refundedAt: Date | null;

  /**
   * Optimistic-lock version counter (#1150).
   * @VersionColumn() auto-increments on every save() and throws
   * OptimisticLockVersionMismatchError when two concurrent saves attempt
   * to overwrite the same version (e.g., simultaneous webhook deliveries).
   * Paired with retryOnVersionConflict() for automatic retry.
   */
  @VersionColumn()
  version: number;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt: Date;
}
