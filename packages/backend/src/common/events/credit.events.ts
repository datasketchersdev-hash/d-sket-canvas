/**
 * Credit-related events
 *
 * These events are emitted when credit operations occur,
 * allowing other modules to react without direct dependencies.
 */

export enum CreditEventType {
  /** Credits were deducted from user account */
  DEDUCTED = 'credit.deducted',
  /** Credits were added to user account */
  ADDED = 'credit.added',
  /** Credit balance is low (below threshold) */
  LOW_BALANCE = 'credit.low_balance',
  /** User has insufficient credits */
  INSUFFICIENT = 'credit.insufficient',
}

/**
 * Base credit event payload
 */
export interface CreditEventPayload {
  userId: string;
  amount: number;
  balanceAfter: number;
  reason: string;
  metadata?: Record<string, unknown> | undefined;
  timestamp: Date;
}

/**
 * Credit deducted event
 * Emitted when credits are deducted from a user's account
 */
export class CreditDeductedEvent {
  constructor(public readonly payload: CreditEventPayload) {}
}

/**
 * Credit added event
 * Emitted when credits are added to a user's account
 */
export class CreditAddedEvent {
  constructor(public readonly payload: CreditEventPayload) {}
}

/**
 * Low balance event
 * Emitted when user's credit balance falls below threshold
 */
export class CreditLowBalanceEvent {
  constructor(
    public readonly payload: CreditEventPayload & {
      threshold: number;
    },
  ) {}
}

/**
 * Insufficient credits event
 * Emitted when user attempts an operation without sufficient credits
 */
export class CreditInsufficientEvent {
  constructor(
    public readonly payload: CreditEventPayload & {
      required: number;
    },
  ) {}
}
