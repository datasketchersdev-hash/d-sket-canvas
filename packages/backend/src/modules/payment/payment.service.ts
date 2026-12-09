import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  HttpException,
  InternalServerErrorException,
  Inject,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  Between,
  LessThanOrEqual,
  MoreThanOrEqual,
  DataSource,
  EntityManager,
  FindOptionsWhere,
  SelectQueryBuilder,
} from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { maskCardNumber } from '../../common/utils/card-mask.util';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v4 as uuid } from 'uuid';
import { Payment, PaymentStatus, PaymentType, PaymentMethod } from '../../entities';
import { appendPaymentHistory } from './payment.helpers';
import { PAYMENT_REPOSITORY, IPaymentRepository } from './repositories';
import { SubscriptionService } from '../subscription/subscription.service';
import { TossPaymentsService, TossPaymentResponse } from './tosspayments.service';
import { PaymentEventType, PaymentCompletedEvent, PaymentRefundedEvent } from '../../common/events';
import {
  PaymentDto,
  InitiatePaymentDto,
  VerifyPaymentDto,
  RefundRequestDto,
  QueryPaymentsDto,
  PaymentListDto,
  BillingSummaryDto,
  PaymentInitiationResponse,
  PaymentVerificationResponse,
  CREDIT_PACKAGES,
  CreditPackageDto,
} from './dto';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private readonly frontendUrl: string;

  constructor(
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository: IPaymentRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly tossPaymentsService: TossPaymentsService,
    private readonly subscriptionService: SubscriptionService,
    private readonly eventEmitter: EventEmitter2,
  ) {
    this.frontendUrl = this.configService.get<string>('FRONTEND_URL', 'http://localhost:5173');
  }

  /**
   * Get available credit packages
   */
  getCreditPackages(): CreditPackageDto[] {
    return CREDIT_PACKAGES;
  }

  /**
   * Get TossPayments client key for frontend
   */
  getClientKey(): string {
    return this.tossPaymentsService.getClientKey();
  }

  /**
   * Initiate a payment
   */
  async initiatePayment(
    userId: string,
    dto: InitiatePaymentDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PaymentInitiationResponse> {
    // Validate amount and type
    if (dto.type === PaymentType.CREDIT_PURCHASE && !dto.credits) {
      throw new BadRequestException('Credits amount is required for credit purchase');
    }

    // #418, #1250: user-scoped advisory lock + transaction to avoid duplicate
    // PENDING creations under concurrent requests.
    const STALE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
    // Generate order ID up front so all tx steps persist a deterministic identifier.
    const orderId = `order-${uuid()}`;

    // Determine description based on type
    let description: string;
    let credits: number | undefined;

    if (dto.type === PaymentType.CREDIT_PURCHASE) {
      // Find matching package — only predefined packages are allowed
      const pkg = CREDIT_PACKAGES.find(p => p.credits === dto.credits);
      if (!pkg) {
        throw new BadRequestException('Invalid credit package');
      }
      if (pkg.priceKrw !== dto.amount) {
        throw new BadRequestException('Invalid amount for credit package');
      }
      credits = dto.credits! + (pkg.bonusCredits || 0);
      description = `Credit purchase: ${dto.credits} credits${pkg?.bonusCredits ? ` (+${pkg.bonusCredits} bonus)` : ''}`;
    } else if (dto.type === PaymentType.SUBSCRIPTION) {
      description = 'Subscription payment';
    } else {
      description = 'Payment';
    }

    const payment = await this.dataSource.transaction(async manager => {
      await this.lockUserPaymentFlow(manager, `payment:initiate:${userId}`);

      const pendingPayments = await this.lockPayment(manager, qb =>
        qb
          .where('payment.userId = :userId', { userId })
          .andWhere('payment.status = :status', { status: PaymentStatus.PENDING }),
      ).getMany();

      const staleThreshold = new Date(Date.now() - STALE_THRESHOLD_MS);

      for (const stale of pendingPayments) {
        if (stale.createdAt < staleThreshold) {
          stale.status = PaymentStatus.CANCELED;
          stale.metadata = {
            ...(stale.metadata || {}),
            failureReason: 'auto_expired_stale',
          };
          await manager.save(stale);
          this.logger.debug(`Auto-expired stale payment: ${stale.id}`);
        }
      }

      const activePending = pendingPayments.filter(
        p => p.status === PaymentStatus.PENDING && p.createdAt >= staleThreshold,
      );
      if (activePending.length > 0) {
        throw new ConflictException(
          '이미 진행 중인 결제가 있습니다. 잠시 후 다시 시도하거나 기존 결제를 취소해주세요.',
        );
      }

      // Create pending payment record in the same transaction as duplicate check.
      const pendingPayment = this.paymentRepository.build({
        userId,
        subscriptionId: dto.subscriptionId || null,
        type: dto.type,
        status: PaymentStatus.PENDING,
        amount: dto.amount,
        currency: 'KRW',
        description,
        externalOrderId: orderId,
        gateway: 'tosspayments',
        metadata: {
          creditsPurchased: credits,
        },
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
      });

      // #1150: append-only history — record initiation event
      appendPaymentHistory(pendingPayment, {
        event: 'initiated',
        to: PaymentStatus.PENDING,
        payload: { type: dto.type, amount: dto.amount, orderId },
      });

      return manager.save(Payment, pendingPayment);
    });

    this.logger.log(
      `[payment] initiated: paymentId=${payment.id} orderId=${orderId} userId=${userId} type=${dto.type} amount=${dto.amount}`,
    );

    // Return payment info for FE to use with TossPayments JS SDK (requestPayment)
    // No server-side TossPayments call needed — the SDK handles checkout on the client
    return {
      paymentId: payment.id,
      orderId,
      checkoutUrl: null,
      amount: dto.amount,
      orderName: description,
    };
  }

  /**
   * Verify payment after TossPayments redirect
   */
  async verifyPayment(
    dto: VerifyPaymentDto,
    requestingUserId: string,
  ): Promise<PaymentVerificationResponse> {
    let result: { payment: Payment; creditsAdded: number | undefined };

    try {
      // #379: Run DB operations inside transaction; emit event AFTER commit to prevent
      // credit grants from firing when the transaction later rolls back.
      result = await this.dataSource.transaction(async manager => {
        // Find payment with pessimistic lock to prevent double-verify race condition
        const payment = await this.lockPayment(manager, qb =>
          qb.where('payment.externalOrderId = :orderId', { orderId: dto.orderId }),
        ).getOne();

        if (!payment) {
          throw new NotFoundException('Payment not found');
        }

        // #423: Verify the requesting user owns this payment
        if (payment.userId !== requestingUserId) {
          throw new BadRequestException('Cannot verify this payment');
        }

        if (payment.status === PaymentStatus.COMPLETED) {
          throw new ConflictException('Payment already completed');
        }

        if (payment.amount !== dto.amount) {
          throw new BadRequestException('Amount mismatch');
        }

        // Confirm payment with TossPayments
        let tossResponse: TossPaymentResponse;
        try {
          tossResponse = await this.tossPaymentsService.confirmPayment(
            dto.paymentKey,
            dto.orderId,
            dto.amount,
          );
        } catch (error) {
          // Update payment as failed
          const prevStatus = payment.status;
          payment.status = PaymentStatus.FAILED;
          payment.failedAt = new Date();
          payment.metadata = {
            ...payment.metadata,
            failureReason: error instanceof Error ? error.message : 'Unknown error',
          };
          // #1150: record failure in append-only history
          appendPaymentHistory(payment, {
            event: 'status_changed',
            from: prevStatus,
            to: PaymentStatus.FAILED,
            payload: { reason: payment.metadata.failureReason },
          });
          await manager.save(payment);

          throw this.normalizePaymentError('verifyPayment', error);
        }

        // Map TossPayments method to our enum
        const method = this.mapPaymentMethod(tossResponse.method);

        // Update payment record
        const prevStatus = payment.status;
        payment.status = PaymentStatus.COMPLETED;
        payment.externalPaymentId = dto.paymentKey;
        payment.method = method;
        payment.completedAt = new Date();
        payment.metadata = {
          ...payment.metadata,
          paymentKey: dto.paymentKey,
          receiptUrl: tossResponse.receipt?.url,
          card: tossResponse.card
            ? {
                company: tossResponse.card.company,
                number: maskCardNumber(tossResponse.card.number), // #1149 PCI-DSS masking
                installmentPlanMonths: tossResponse.card.installmentPlanMonths,
                isInterestFree: tossResponse.card.isInterestFree,
              }
            : undefined,
          easyPay: tossResponse.easyPay
            ? {
                provider: tossResponse.easyPay.provider,
              }
            : undefined,
        };
        // #1150: record verification success in append-only history
        appendPaymentHistory(payment, {
          event: 'verified',
          from: prevStatus,
          to: PaymentStatus.COMPLETED,
          payload: { paymentKey: dto.paymentKey, method },
        });

        // #235: Compensation transaction — if DB save fails after TossPayments confirmed,
        // cancel the payment to avoid charging user without granting credits/subscription.
        try {
          await manager.save(payment);
        } catch (dbError) {
          this.logger.error(
            `[payment] DB save failed after TossPayments confirm: paymentKey=${dto.paymentKey} orderId=${dto.orderId} — initiating compensation cancel`,
            dbError instanceof Error ? dbError.stack : String(dbError),
          );
          try {
            await this.tossPaymentsService.cancelPayment(
              dto.paymentKey,
              'DB save failure — automatic compensation cancel',
            );
            this.logger.warn(`[payment] compensation cancel success: paymentKey=${dto.paymentKey}`);
          } catch (cancelError) {
            this.logger.error(
              `[payment] compensation cancel FAILED: paymentKey=${dto.paymentKey} — MANUAL INTERVENTION REQUIRED`,
              cancelError instanceof Error ? cancelError.stack : String(cancelError),
            );
          }

          this.logger.error(
            `[payment] verifyPayment compensation path failed: paymentKey=${dto.paymentKey} orderId=${dto.orderId}`,
          );
          throw this.normalizePaymentError('verifyPayment', dbError);
        }

        let creditsAdded: number | undefined;
        if (payment.type === PaymentType.CREDIT_PURCHASE) {
          creditsAdded = payment.metadata?.creditsPurchased;
        }

        return { payment, creditsAdded };
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw this.normalizePaymentError('verifyPayment', error);
    }

    // Emit event after the transaction has committed so the DB record is visible
    // to listeners (e.g. CreditModule granting credits).
    this.eventEmitter.emit(
      PaymentEventType.COMPLETED,
      new PaymentCompletedEvent({
        paymentId: result.payment.id,
        userId: result.payment.userId,
        type: result.payment.type,
        status: result.payment.status,
        amount: result.payment.amount,
        credits: result.creditsAdded,
        subscriptionId: result.payment.subscriptionId || undefined,
        metadata: result.payment.metadata ? { ...result.payment.metadata } : undefined,
        timestamp: new Date(),
      }),
    );

    this.logger.log(
      `[payment] completed: paymentId=${result.payment.id} paymentKey=${dto.paymentKey} userId=${result.payment.userId} amount=${result.payment.amount} credits=${result.creditsAdded ?? 0}`,
    );

    return {
      payment: this.toDto(result.payment),
      success: true,
      creditsAdded: result.creditsAdded,
    };
  }

  /**
   * Process refund
   *
   * #415 + #425 + #462: Two-phase refund flow.
   * Phase 1 (transaction): Lock payment row (pessimistic_write), validate, call TossPayments cancel (irreversible).
   * Phase 2 (outside transaction): Retry DB save up to MAX_DB_RETRIES times.
   *   - TossPayments refund is never reversed even if DB save fails — that would double-charge the user.
   *   - CRITICAL error is logged if all retries fail — manual intervention required.
   * Event is emitted only after successful DB save.
   */
  async refundPayment(
    userId: string,
    dto: RefundRequestDto,
    isAdmin: boolean = false,
  ): Promise<PaymentDto> {
    const MAX_DB_RETRIES = 3;

    // Phase 1: Validate and call external API inside transaction with pessimistic lock
    const { payment, amount } = await this.dataSource.transaction(async manager => {
      const p = await this.lockPayment(manager, qb =>
        qb.where('payment.id = :id', { id: dto.paymentId }),
      ).getOne();

      if (!p) {
        throw new NotFoundException('Payment not found');
      }

      if (!isAdmin && p.userId !== userId) {
        throw new BadRequestException('Not authorized to refund this payment');
      }

      if (p.status !== PaymentStatus.COMPLETED) {
        throw new BadRequestException('Can only refund completed payments');
      }

      if (!p.externalPaymentId) {
        throw new BadRequestException('Payment cannot be refunded');
      }

      const amt = dto.amount || p.amount - p.refundedAmount;
      if (amt > p.amount - p.refundedAmount) {
        throw new BadRequestException('Refund amount exceeds available amount');
      }

      const key = p.externalPaymentId;

      // Call external refund API (irreversible once successful)
      await this.tossPaymentsService.cancelPayment(key, dto.reason, amt);

      // Update payment object in memory — DB save happens outside with retry
      const prevStatus = p.status;
      p.refundedAmount += amt;
      p.status = p.refundedAmount >= p.amount ? PaymentStatus.REFUNDED : PaymentStatus.COMPLETED;
      p.refundedAt = new Date();
      p.metadata = {
        ...p.metadata,
        refundReason: dto.reason,
      };
      // #1150: append-only history — record refund event
      appendPaymentHistory(p, {
        event: 'refunded',
        from: prevStatus,
        to: p.status,
        payload: { amount: amt, reason: dto.reason },
      });

      return { payment: p, paymentKey: key, amount: amt };
    });

    const updatedPayment = payment;
    const refundAmount = amount;

    // Phase 2: DB save with retry.
    // TossPayments refund is irreversible — we never reverse it, only retry the DB record update.
    for (let attempt = 1; attempt <= MAX_DB_RETRIES; attempt++) {
      try {
        await this.paymentRepository.save(updatedPayment);
        break;
      } catch (dbError) {
        const errMsg = dbError instanceof Error ? dbError.message : String(dbError);
        this.logger.warn(
          `[payment] refund DB save retry: paymentId=${updatedPayment.id} attempt=${attempt}/${MAX_DB_RETRIES} error=${errMsg}`,
        );
        if (attempt === MAX_DB_RETRIES) {
          this.logger.error(
            `[payment] CRITICAL — refund DB save FAILED after TossPayments refund: paymentId=${updatedPayment.id} ` +
              `TossPayments refund was processed but DB not updated. MANUAL INTERVENTION REQUIRED.`,
            dbError instanceof Error ? dbError.stack : String(dbError),
          );
          throw this.normalizePaymentError('refundPayment', dbError);
        }
      }
    }

    // Emit event after successful DB save
    this.eventEmitter.emit(
      PaymentEventType.REFUNDED,
      new PaymentRefundedEvent({
        paymentId: updatedPayment.id,
        userId: updatedPayment.userId,
        type: updatedPayment.type,
        status: updatedPayment.status,
        amount: updatedPayment.amount,
        refundAmount,
        reason: dto.reason,
        metadata: updatedPayment.metadata ? { ...updatedPayment.metadata } : undefined,
        timestamp: new Date(),
      }),
    );

    this.logger.log(
      `[payment] refunded: paymentId=${updatedPayment.id} userId=${updatedPayment.userId} amount=${refundAmount} reason=${dto.reason}`,
    );

    return this.toDto(updatedPayment);
  }

  /**
   * Get payment by ID
   */
  async getPayment(userId: string, paymentId: string): Promise<PaymentDto> {
    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId, userId } as FindOptionsWhere<Payment>,
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return this.toDto(payment);
  }

  /**
   * Cancel the user's active pending payment (user-initiated)
   */
  async cancelPendingPayment(userId: string): Promise<{ canceled: boolean; paymentId: string }> {
    // #426: Use pessimistic_write lock to prevent race condition between concurrent
    // cancel requests (findOne → save window). A second concurrent request would
    // also find the same PENDING record without the lock, resulting in a double-cancel.
    return this.dataSource.transaction(async manager => {
      const pending = await this.lockPayment(manager, qb =>
        qb
          .where('payment.userId = :userId', { userId })
          .andWhere('payment.status = :status', { status: PaymentStatus.PENDING })
          .orderBy('payment.createdAt', 'DESC'),
      ).getOne();

      if (!pending) {
        throw new NotFoundException('진행 중인 결제를 찾을 수 없습니다.');
      }

      pending.status = PaymentStatus.CANCELED;
      pending.metadata = {
        ...(pending.metadata || {}),
        failureReason: 'user_canceled',
      };
      await manager.save(pending);

      this.logger.log(
        `[payment] pending canceled by user: paymentId=${pending.id} userId=${userId}`,
      );

      return { canceled: true, paymentId: pending.id };
    });
  }

  /**
   * List user's payments
   */
  async listPayments(userId: string, query: QueryPaymentsDto): Promise<PaymentListDto> {
    const page = query.page || 1;
    const limit = Math.min(query.limit || 20, 100);
    const skip = (page - 1) * limit;

    const whereClause: FindOptionsWhere<Payment> = { userId };

    if (query.status) {
      whereClause.status = query.status;
    }

    if (query.type) {
      whereClause.type = query.type;
    }

    if (query.startDate && query.endDate) {
      whereClause.createdAt = Between(new Date(query.startDate), new Date(query.endDate));
    } else if (query.startDate) {
      whereClause.createdAt = MoreThanOrEqual(new Date(query.startDate));
    } else if (query.endDate) {
      whereClause.createdAt = LessThanOrEqual(new Date(query.endDate));
    }

    const [items, total] = await this.paymentRepository.findAndCount({
      where: whereClause,
      order: { createdAt: 'DESC' as const },
      skip,
      take: limit,
    });

    // Calculate total amount
    const totalAmount = items.reduce((sum, p) => {
      if (p.status === PaymentStatus.COMPLETED) {
        return sum + p.amount - p.refundedAmount;
      }
      return sum;
    }, 0);

    return {
      items: items.map(p => this.toDto(p)),
      total,
      totalAmount,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get billing summary for user
   */
  async getBillingSummary(userId: string): Promise<BillingSummaryDto> {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    // #977: Use aggregate queries instead of loading all payments into memory
    const [summaryResult, recentPayments, subscription] = await Promise.all([
      this.paymentRepository.getBillingSummaryAggregates(userId, startOfMonth),
      this.paymentRepository.findAll({
        where: { userId, status: PaymentStatus.COMPLETED },
        order: { createdAt: 'DESC' as const },
        take: 5,
      }),
      this.subscriptionService.getCurrentSubscription(userId),
    ]);

    let nextBillingDate: Date | undefined;
    let nextBillingAmount: number | undefined;

    if (subscription && subscription.autoRenew && subscription.plan.monthlyPriceKrw > 0) {
      nextBillingDate = subscription.currentPeriodEnd;
      nextBillingAmount =
        subscription.billingInterval === 'yearly'
          ? subscription.plan.yearlyPriceKrw
          : subscription.plan.monthlyPriceKrw;
    }

    return {
      totalSpent: parseInt(summaryResult?.totalSpent ?? '0', 10),
      thisMonthSpent: parseInt(summaryResult?.thisMonthSpent ?? '0', 10),
      paymentCount: parseInt(summaryResult?.paymentCount ?? '0', 10),
      nextBillingDate,
      nextBillingAmount,
      recentPayments: recentPayments.map(p => this.toDto(p)),
    };
  }

  /**
   * Handle TossPayments webhook
   *
   * #421: Idempotency key check — TossPayments may retry the same webhook event.
   * We use `{eventType}:{orderId}` as the idempotency key stored in payment metadata
   * to skip duplicate deliveries without double-processing.
   */
  async handleWebhook(eventType: string, data: Record<string, unknown>): Promise<void> {
    const orderIdForLog = this.extractWebhookOrderId(data) ?? '?';
    this.logger.log(`[payment] webhook received: eventType=${eventType} orderId=${orderIdForLog}`);

    // Build idempotency key from event type + orderId (unique per webhook delivery)
    // #998: Wrap check + update in a single transaction with pessimistic_write lock
    // to eliminate the TOCTOU window where two concurrent deliveries could both pass
    // the "already processed" check before either writes the idempotency key.
    if (eventType === 'PAYMENT_STATUS_CHANGED' && !orderIdForLog) {
      this.logger.warn('[payment] webhook skipped: PAYMENT_STATUS_CHANGED missing orderId');
      return;
    }

    const orderId = this.extractWebhookOrderId(data);
    if (orderId) {
      const idempotencyKey = `webhook:${eventType}:${orderId}`;
      let isDuplicate = false;

      await this.dataSource.transaction(async manager => {
        const existing = await this.lockPayment(manager, qb =>
          qb.where('payment.externalOrderId = :orderId', { orderId }),
        ).getOne();

        if (existing) {
          const processedKeys = existing.metadata?.processedWebhookKeys ?? [];
          if (processedKeys.includes(idempotencyKey)) {
            // INFO — idempotency event is audit-relevant (proves we honored TossPayments retry)
            this.logger.log(
              `[payment] webhook duplicate skipped: idempotencyKey=${idempotencyKey}`,
            );
            // #1150: record the duplicate delivery in history for audit completeness
            appendPaymentHistory(existing, {
              event: 'webhook_duplicate',
              idempotencyKey,
              payload: { eventType },
            });
            await manager.save(Payment, existing);
            isDuplicate = true;
            return;
          }
          // Atomically mark this delivery as processed within the same transaction.
          // #1064: cap the key array at 20 entries to prevent unbounded growth.
          existing.metadata = {
            ...(existing.metadata || {}),
            processedWebhookKeys: [...processedKeys, idempotencyKey].slice(-20),
          };
          // #1150: record webhook receipt in append-only history
          appendPaymentHistory(existing, {
            event: 'webhook_received',
            idempotencyKey,
            payload: { eventType },
          });
          await manager.save(Payment, existing);
        }
      });

      if (isDuplicate) return;
    }

    switch (eventType) {
      case 'PAYMENT_STATUS_CHANGED':
        try {
          await this.handlePaymentStatusChange(data);
        } catch (error) {
          this.logger.error(
            `[payment] handlePaymentStatusChange failed: eventType=${eventType} orderId=${orderIdForLog}`,
            error instanceof Error ? error.stack : String(error),
          );
          throw this.normalizePaymentError('handlePaymentStatusChange', error);
        }
        break;
      case 'BILLING_EXECUTED':
        try {
          await this.handleBillingExecuted(data);
        } catch (error) {
          this.logger.error(
            `[payment] handleBillingExecuted failed: eventType=${eventType} orderId=${orderIdForLog}`,
            error instanceof Error ? error.stack : String(error),
          );
          throw this.normalizePaymentError('handleBillingExecuted', error);
        }
        break;
      default:
        this.logger.warn(`[payment] webhook unhandled: eventType=${eventType}`);
    }
  }

  // Private helper methods

  /**
   * #979: Reusable pessimistic lock helper — avoids repeating the
   * manager.getRepository().createQueryBuilder().setLock() boilerplate.
   */
  private lockPayment(
    manager: EntityManager,
    customize: (qb: SelectQueryBuilder<Payment>) => SelectQueryBuilder<Payment>,
  ): SelectQueryBuilder<Payment> {
    const qb = manager
      .getRepository(Payment)
      .createQueryBuilder('payment')
      .setLock('pessimistic_write');
    return customize(qb);
  }

  /** Acquire transaction-scoped advisory lock for payment flow serialization. */
  private async lockUserPaymentFlow(manager: EntityManager, lockKey: string): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);
  }

  /** Normalize unexpected dependency/DB failures into explicit domain exceptions. */
  private normalizePaymentError(context: string, error: unknown): Error {
    if (error instanceof HttpException) {
      const status = error.getStatus();
      if (status >= 500) {
        this.logger.error(
          `[payment] ${context} dependency/system error: ${error.message}`,
          error.stack,
        );
        return new InternalServerErrorException('Payment processing failed');
      }
      return error;
    }

    this.logger.error(
      `[payment] ${context} unexpected error: ${error instanceof Error ? error.message : String(error)}`,
      error instanceof Error ? error.stack : undefined,
    );
    return new InternalServerErrorException('Payment service unavailable');
  }

  /** Extract and sanitize TossPayments order id from webhook payload. */
  private extractWebhookOrderId(data: Record<string, unknown>): string | undefined {
    if (typeof data?.orderId !== 'string') {
      return undefined;
    }

    const trimmedOrderId = data.orderId.trim();
    return trimmedOrderId.length > 0 ? trimmedOrderId : undefined;
  }

  /**
   * #361: Webhook status change handler — use pessimistic lock to prevent
   * concurrent webhook deliveries from creating inconsistent payment state.
   * Status update is persisted atomically within a transaction.
   */
  private async handlePaymentStatusChange(data: Record<string, unknown>): Promise<void> {
    const status = data.status as string | undefined;
    const orderId = this.extractWebhookOrderId(data);
    if (!orderId) {
      this.logger.warn('[payment] webhook status change skipped: missing orderId');
      return;
    }

    try {
      await this.dataSource.transaction(async manager => {
        const payment = await this.lockPayment(manager, qb =>
          qb.where('payment.externalOrderId = :orderId', { orderId }),
        ).getOne();

        if (!payment) {
          this.logger.warn(`[payment] webhook payment not found: orderId=${orderId}`);
          return;
        }

        // Guard: skip if already in a terminal state — INFO for audit trail
        if (
          payment.status === PaymentStatus.REFUNDED ||
          payment.status === PaymentStatus.CANCELED
        ) {
          this.logger.log(
            `[payment] webhook skipped (terminal state): paymentId=${payment.id} status=${payment.status}`,
          );
          return;
        }

        const prevStatus = payment.status;
        if (status === 'CANCELED' || status === 'PARTIAL_CANCELED') {
          payment.status = PaymentStatus.REFUNDED;
          payment.refundedAt = new Date();
        } else if (status === 'EXPIRED') {
          payment.status = PaymentStatus.CANCELED;
        }

        // #1150: append status change to history (even if status didn't change —
        // the webhook delivery itself is worth recording)
        appendPaymentHistory(payment, {
          event: 'status_changed',
          from: prevStatus,
          to: payment.status,
          payload: { webhookStatus: status, orderId },
        });

        await manager.save(Payment, payment);
        this.logger.log(
          `[payment] webhook status updated: paymentId=${payment.id} status=${payment.status} orderId=${orderId}`,
        );
      });
    } catch (error) {
      this.logger.error(
        `[payment] webhook status change failed: orderId=${orderId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw this.normalizePaymentError('handlePaymentStatusChange', error);
    }
  }

  /**
   * #999: Handle TossPayments BILLING_EXECUTED webhook.
   * Fired when TossPayments auto-charges a saved billing key for subscription renewal.
   * Resolves the subscription via billingKey, renews the period, and emits a
   * SubscriptionRenewedEvent — CreditModule listens and grants monthly credits.
   */
  private async handleBillingExecuted(data: Record<string, unknown>): Promise<void> {
    const billingKey = typeof data?.billingKey === 'string' ? data.billingKey : undefined;
    const orderId = typeof data?.orderId === 'string' ? data.orderId : undefined;
    const amount = typeof data?.amount === 'number' ? data.amount : undefined;

    const maskedBilling = billingKey ? `${billingKey.slice(0, 8)}...` : '<missing>';
    this.logger.log(
      `[payment] billing executed: billingKey=${maskedBilling} orderId=${orderId} amount=${amount}`,
    );

    if (!billingKey) {
      this.logger.warn('[payment] BILLING_EXECUTED webhook missing billingKey — skipping renewal');
      return;
    }

    try {
      const subscription = await this.subscriptionService.findByBillingKey(billingKey);
      if (!subscription) {
        this.logger.warn(
          `[payment] no active subscription for billingKey=${maskedBilling} — skipping renewal`,
        );
        return;
      }

      await this.subscriptionService.renewSubscription(subscription.id);
      this.logger.log(
        `[payment] subscription renewed: subscriptionId=${subscription.id} userId=${subscription.userId} via=BILLING_EXECUTED`,
      );
    } catch (error) {
      this.logger.error(
        `[payment] handleBillingExecuted failed: billingKey=${maskedBilling}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw this.normalizePaymentError('handleBillingExecuted', error);
    }
  }

  private mapPaymentMethod(method: string): PaymentMethod | null {
    const mapping: Record<string, PaymentMethod> = {
      카드: PaymentMethod.CARD,
      CARD: PaymentMethod.CARD,
      계좌이체: PaymentMethod.BANK_TRANSFER,
      TRANSFER: PaymentMethod.BANK_TRANSFER,
      가상계좌: PaymentMethod.VIRTUAL_ACCOUNT,
      VIRTUAL_ACCOUNT: PaymentMethod.VIRTUAL_ACCOUNT,
      휴대폰: PaymentMethod.MOBILE,
      MOBILE_PHONE: PaymentMethod.MOBILE,
      간편결제: PaymentMethod.EASY_PAY,
      EASY_PAY: PaymentMethod.EASY_PAY,
    };
    return mapping[method] || null;
  }

  private toDto(payment: Payment): PaymentDto {
    return {
      id: payment.id,
      userId: payment.userId,
      subscriptionId: payment.subscriptionId || undefined,
      type: payment.type,
      status: payment.status,
      method: payment.method || undefined,
      amount: payment.amount,
      currency: payment.currency,
      refundedAmount: payment.refundedAmount,
      description: payment.description,
      externalPaymentId: payment.externalPaymentId || undefined,
      receiptUrl: payment.metadata?.receiptUrl || undefined,
      gateway: payment.gateway,
      completedAt: payment.completedAt || undefined,
      failedAt: payment.failedAt || undefined,
      refundedAt: payment.refundedAt || undefined,
      createdAt: payment.createdAt,
    };
  }
}
