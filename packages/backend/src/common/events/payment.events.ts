/**
 * Payment-related events
 *
 * These events are emitted during payment lifecycle,
 * allowing other modules to react without direct dependencies.
 */

import { PaymentStatus, PaymentType } from '../../entities';

export enum PaymentEventType {
  /** Payment was completed successfully */
  COMPLETED = 'payment.completed',
  /** Payment failed */
  FAILED = 'payment.failed',
  /** Payment was refunded */
  REFUNDED = 'payment.refunded',
}

/**
 * Base payment event payload
 */
export interface PaymentEventPayload {
  paymentId: string;
  userId: string;
  type: PaymentType;
  status: PaymentStatus;
  amount: number;
  metadata?: Record<string, unknown> | undefined;
  timestamp: Date;
}

/**
 * Payment completed event
 * Emitted when a payment is successfully completed
 */
export class PaymentCompletedEvent {
  constructor(
    public readonly payload: PaymentEventPayload & {
      credits?: number | undefined;
      subscriptionId?: string | undefined;
    },
  ) {}
}

/**
 * Payment failed event
 * Emitted when a payment fails
 */
export class PaymentFailedEvent {
  constructor(
    public readonly payload: PaymentEventPayload & {
      reason: string;
    },
  ) {}
}

/**
 * Payment refunded event
 * Emitted when a payment is refunded
 */
export class PaymentRefundedEvent {
  constructor(
    public readonly payload: PaymentEventPayload & {
      refundAmount: number;
      reason: string;
    },
  ) {}
}
