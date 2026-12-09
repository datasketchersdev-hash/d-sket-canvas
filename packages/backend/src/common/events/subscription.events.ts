/**
 * Subscription-related events
 *
 * These events are emitted during subscription lifecycle,
 * allowing other modules to react without direct dependencies.
 */

import { SubscriptionStatus, PlanType } from '../../entities';

export enum SubscriptionEventType {
  /** New subscription created */
  CREATED = 'subscription.created',
  /** Subscription plan changed */
  PLAN_CHANGED = 'subscription.plan_changed',
  /** Subscription renewed */
  RENEWED = 'subscription.renewed',
  /** Subscription cancelled */
  CANCELLED = 'subscription.cancelled',
  /** Subscription expired */
  EXPIRED = 'subscription.expired',
}

/**
 * Base subscription event payload
 */
export interface SubscriptionEventPayload {
  subscriptionId: string;
  userId: string;
  status: SubscriptionStatus;
  planType: PlanType;
  timestamp: Date;
}

/**
 * Subscription created event
 */
export class SubscriptionCreatedEvent {
  constructor(
    public readonly payload: SubscriptionEventPayload & {
      monthlyCredits: number;
    },
  ) {}
}

/**
 * Subscription plan changed event
 */
export class SubscriptionPlanChangedEvent {
  constructor(
    public readonly payload: SubscriptionEventPayload & {
      oldPlanType: PlanType;
      newPlanType: PlanType;
      creditsDiff: number;
    },
  ) {}
}

/**
 * Subscription renewed event
 */
export class SubscriptionRenewedEvent {
  constructor(
    public readonly payload: SubscriptionEventPayload & {
      monthlyCredits: number;
      periodEnd: Date;
    },
  ) {}
}

/**
 * Subscription cancelled event
 */
export class SubscriptionCancelledEvent {
  constructor(
    public readonly payload: SubscriptionEventPayload & {
      immediate: boolean;
      reason?: string | undefined;
    },
  ) {}
}

/**
 * Subscription expired event
 */
export class SubscriptionExpiredEvent {
  constructor(public readonly payload: SubscriptionEventPayload) {}
}
