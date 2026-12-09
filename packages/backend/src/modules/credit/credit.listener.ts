import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CreditService } from './credit.service';
import {
  PaymentEventType,
  PaymentCompletedEvent,
  PaymentRefundedEvent,
  SubscriptionEventType,
  SubscriptionCreatedEvent,
  SubscriptionPlanChangedEvent,
  SubscriptionRenewedEvent,
  InvitationEventType,
  InvitationAcceptedEvent,
} from '../../common/events';
import { PaymentType } from '../../entities';

/**
 * Credit Event Listener
 *
 * Listens to events from other modules and processes credit operations.
 * This eliminates the need for direct dependencies from Payment/Subscription to Credit.
 *
 * #417: All handlers use retryWithBackoff to retry transient failures
 * (DB connection drops, lock timeouts) before giving up. Permanent failures
 * (user not found, validation) are not retried.
 */
@Injectable()
export class CreditEventListener {
  private readonly logger = new Logger(CreditEventListener.name);
  private static readonly MAX_RETRIES = 3;
  private static readonly BASE_DELAY_MS = 500;

  constructor(private readonly creditService: CreditService) {}

  /**
   * #417: Retry helper with exponential backoff for transient failures.
   * Non-retryable errors (BadRequest, NotFound) are thrown immediately.
   */
  private async retryWithBackoff<T>(operation: () => Promise<T>, context: string): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= CreditEventListener.MAX_RETRIES; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        // Don't retry validation/not-found errors
        const errName = (error as { name?: string })?.name;
        if (errName === 'BadRequestException' || errName === 'NotFoundException') {
          throw error;
        }
        if (attempt < CreditEventListener.MAX_RETRIES) {
          const delay = CreditEventListener.BASE_DELAY_MS * Math.pow(2, attempt - 1);
          this.logger.warn(
            `${context}: attempt ${attempt}/${CreditEventListener.MAX_RETRIES} failed, retrying in ${delay}ms. Error: ${error instanceof Error ? error.message : String(error)}`,
          );
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    throw lastError;
  }

  /**
   * Handle payment completion
   * Grant credits when a credit purchase payment is completed
   */
  @OnEvent(PaymentEventType.COMPLETED)
  async handlePaymentCompleted(event: PaymentCompletedEvent): Promise<void> {
    const { userId, type, credits, paymentId } = event.payload;

    if (type !== PaymentType.CREDIT_PURCHASE || !credits || credits <= 0) {
      return;
    }

    try {
      await this.retryWithBackoff(
        () =>
          this.creditService.addCredits(
            userId,
            credits,
            `Credit purchase payment completed`,
            undefined,
            { paymentId, source: 'payment' },
          ),
        `handlePaymentCompleted(payment=${paymentId})`,
      );
      this.logger.log(`Granted ${credits} credits to user ${userId} for payment ${paymentId}`);
    } catch (error) {
      this.logger.error(
        `CRITICAL: Failed to grant ${credits} credits for payment ${paymentId} after ${CreditEventListener.MAX_RETRIES} retries. Manual reconciliation required. Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Handle payment refund
   * Deduct credits when a credit purchase payment is refunded
   */
  @OnEvent(PaymentEventType.REFUNDED)
  async handlePaymentRefunded(event: PaymentRefundedEvent): Promise<void> {
    const { userId, type, amount, refundAmount, paymentId, metadata } = event.payload;

    if (type !== PaymentType.CREDIT_PURCHASE) {
      return;
    }

    const originalCredits = metadata?.creditsPurchased as number;
    if (!originalCredits || originalCredits <= 0) {
      return;
    }

    const creditsToDeduct = Math.round(originalCredits * (refundAmount / amount));

    try {
      await this.retryWithBackoff(async () => {
        const currentBalance = await this.creditService.getBalance(userId);
        const safeDeduction = Math.min(creditsToDeduct, currentBalance);

        if (safeDeduction <= 0) {
          this.logger.warn(
            `Refund for ${paymentId}: user ${userId} has 0 credits, skipping deduction (would have deducted ${creditsToDeduct})`,
          );
          return;
        }

        await this.creditService.deductCredits(
          userId,
          safeDeduction,
          `Refund for payment ${paymentId}`,
          {
            paymentId,
            refundAmount,
            originalDeduction: creditsToDeduct,
            actualDeduction: safeDeduction,
            source: 'refund',
          },
        );

        this.logger.log(
          `Deducted ${safeDeduction}/${creditsToDeduct} credits from user ${userId} for refund of payment ${paymentId}`,
        );
      }, `handlePaymentRefunded(payment=${paymentId})`);
    } catch (error) {
      this.logger.error(
        `CRITICAL: Failed to deduct credits for refund ${paymentId} after ${CreditEventListener.MAX_RETRIES} retries. Manual reconciliation required. Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Handle subscription creation
   * Grant initial credits when a subscription is created
   */
  @OnEvent(SubscriptionEventType.CREATED)
  async handleSubscriptionCreated(event: SubscriptionCreatedEvent): Promise<void> {
    const { userId, subscriptionId, planType, monthlyCredits } = event.payload;

    if (monthlyCredits <= 0) {
      return;
    }

    try {
      await this.retryWithBackoff(
        () =>
          this.creditService.addCredits(
            userId,
            monthlyCredits,
            `Subscription credits: ${planType} plan`,
            undefined,
            { subscriptionId, planType, source: 'subscription' },
          ),
        `handleSubscriptionCreated(sub=${subscriptionId})`,
      );
      this.logger.log(
        `Granted ${monthlyCredits} subscription credits to user ${userId} for ${planType} plan`,
      );
    } catch (error) {
      this.logger.error(
        `CRITICAL: Failed to grant subscription credits for ${subscriptionId} after ${CreditEventListener.MAX_RETRIES} retries. Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Handle subscription plan change
   * Adjust credits when user upgrades or downgrades plan
   */
  @OnEvent(SubscriptionEventType.PLAN_CHANGED)
  async handleSubscriptionPlanChanged(event: SubscriptionPlanChangedEvent): Promise<void> {
    const { userId, subscriptionId, oldPlanType, newPlanType, creditsDiff } = event.payload;

    if (creditsDiff === 0) {
      return;
    }

    try {
      if (creditsDiff > 0) {
        await this.retryWithBackoff(
          () =>
            this.creditService.addCredits(
              userId,
              creditsDiff,
              `Plan upgrade: ${oldPlanType} → ${newPlanType}`,
              undefined,
              { subscriptionId, oldPlanType, newPlanType, source: 'plan_change' },
            ),
          `handleSubscriptionPlanChanged(sub=${subscriptionId})`,
        );
        this.logger.log(
          `Granted ${creditsDiff} additional credits to user ${userId} for plan upgrade to ${newPlanType}`,
        );
      } else {
        // BUG #6: Downgrade — cap balance at new plan's credit allocation.
        // Deduct |creditsDiff| credits, but never below zero.
        await this.retryWithBackoff(async () => {
          const currentBalance = await this.creditService.getBalance(userId);
          const toDeduct = Math.abs(creditsDiff);
          const safeDeduction = Math.min(toDeduct, currentBalance);

          if (safeDeduction <= 0) {
            this.logger.log(
              `Downgrade ${subscriptionId}: user ${userId} balance (${currentBalance}) already within new plan limit, no deduction needed`,
            );
            return;
          }

          await this.creditService.deductCredits(
            userId,
            safeDeduction,
            `Plan downgrade: ${oldPlanType} → ${newPlanType}`,
            { subscriptionId, oldPlanType, newPlanType, source: 'plan_downgrade' },
          );
          this.logger.log(
            `Deducted ${safeDeduction} credits from user ${userId} on downgrade to ${newPlanType}`,
          );
        }, `handleSubscriptionPlanChanged(sub=${subscriptionId})`);
      }
    } catch (error) {
      this.logger.error(
        `CRITICAL: Failed to adjust credits for plan change ${subscriptionId} after ${CreditEventListener.MAX_RETRIES} retries. Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Handle invitation accepted — #136: Referral credits
   * Grant 50 credits each to inviter and invitee
   */
  @OnEvent(InvitationEventType.ACCEPTED)
  async handleInvitationAccepted(event: InvitationAcceptedEvent): Promise<void> {
    const { inviterId, inviteeId, invitationId, resourceType } = event.payload;
    const REFERRAL_CREDITS = 50;

    try {
      await this.retryWithBackoff(
        () =>
          this.creditService.addCredits(
            inviterId,
            REFERRAL_CREDITS,
            `Referral bonus: invitation accepted (${resourceType})`,
            undefined,
            { invitationId, referralRole: 'inviter', source: 'referral' },
          ),
        `handleInvitationAccepted:inviter(inv=${invitationId})`,
      );

      await this.retryWithBackoff(
        () =>
          this.creditService.addCredits(
            inviteeId,
            REFERRAL_CREDITS,
            `Welcome bonus: accepted invitation (${resourceType})`,
            undefined,
            { invitationId, referralRole: 'invitee', source: 'referral' },
          ),
        `handleInvitationAccepted:invitee(inv=${invitationId})`,
      );

      this.logger.log(
        `Referral credits granted: ${REFERRAL_CREDITS} each to inviter ${inviterId} and invitee ${inviteeId}`,
      );
    } catch (error) {
      this.logger.error(
        `CRITICAL: Failed to grant referral credits for invitation ${invitationId} after retries. Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Handle new user registration — #1009: wire initializeCredits to registration
   * Grant 100 welcome credits to every newly registered user.
   */
  @OnEvent('user.registered')
  async handleUserRegistered(event: {
    userId: string;
    referralCode?: string | null;
  }): Promise<void> {
    const { userId } = event;
    try {
      await this.retryWithBackoff(
        () => this.creditService.initializeCredits(userId),
        `handleUserRegistered(user=${userId})`,
      );
      this.logger.log(`Initialized 100 welcome credits for new user ${userId}`);
    } catch (error) {
      this.logger.error(
        `CRITICAL: Failed to initialize credits for user ${userId} after ${CreditEventListener.MAX_RETRIES} retries. Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Handle subscription renewal
   * Grant monthly credits when a subscription is renewed
   */
  @OnEvent(SubscriptionEventType.RENEWED)
  async handleSubscriptionRenewed(event: SubscriptionRenewedEvent): Promise<void> {
    const { userId, subscriptionId, planType, monthlyCredits } = event.payload;

    if (monthlyCredits <= 0) {
      return;
    }

    try {
      await this.retryWithBackoff(
        () =>
          this.creditService.addCredits(
            userId,
            monthlyCredits,
            `Subscription renewal: ${planType} plan`,
            undefined,
            { subscriptionId, planType, source: 'subscription_renewal' },
          ),
        `handleSubscriptionRenewed(sub=${subscriptionId})`,
      );
      this.logger.log(
        `Granted ${monthlyCredits} renewal credits to user ${userId} for ${planType} plan`,
      );
    } catch (error) {
      this.logger.error(
        `CRITICAL: Failed to grant renewal credits for ${subscriptionId} after ${CreditEventListener.MAX_RETRIES} retries. Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}
