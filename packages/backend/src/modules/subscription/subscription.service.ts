import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Inject,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Not, IsNull, DataSource } from 'typeorm';
import { withAdvisoryLock } from '../../common/db/advisory-lock';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Subscription,
  SubscriptionStatus,
  CancellationReason,
  SubscriptionPlan,
  PlanType,
  BillingInterval,
} from '../../entities';
import {
  SUBSCRIPTION_REPOSITORY,
  SUBSCRIPTION_PLAN_REPOSITORY,
  ISubscriptionRepository,
  ISubscriptionPlanRepository,
} from './repositories';
import {
  SubscriptionEventType,
  SubscriptionCreatedEvent,
  SubscriptionPlanChangedEvent,
  SubscriptionRenewedEvent,
  SubscriptionCancelledEvent,
  SubscriptionExpiredEvent,
} from '../../common/events';
import {
  SubscriptionDto,
  CreateSubscriptionDto,
  ChangePlanDto,
  CancelSubscriptionDto,
  UpdateSubscriptionDto,
  SubscriptionWithUsageDto,
  QuerySubscriptionsDto,
  SubscriptionHistoryDto,
  SubscriptionPlanDto,
  StartTrialDto,
  TrialStatusDto,
} from './dto';
import { PaginationHelper } from '../../common/pagination';

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY)
    private readonly subscriptionRepository: ISubscriptionRepository,
    @Inject(SUBSCRIPTION_PLAN_REPOSITORY)
    private readonly planRepository: ISubscriptionPlanRepository,
    private readonly eventEmitter: EventEmitter2,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Get all available subscription plans
   */
  async getPlans(): Promise<SubscriptionPlanDto[]> {
    const plans = await this.planRepository.findAll({
      where: { isActive: true },
      order: { displayOrder: 'ASC' },
    });

    return plans.map(plan => this.toPlanDto(plan));
  }

  /**
   * Get a specific plan by type
   */
  async getPlanByType(type: PlanType): Promise<SubscriptionPlan> {
    const plan = await this.planRepository.findOne({
      where: { type, isActive: true },
    });

    if (!plan) {
      throw new NotFoundException(`Plan not found: ${type}`);
    }

    return plan;
  }

  /**
   * Get user's current active subscription
   */
  async getCurrentSubscription(userId: string): Promise<SubscriptionDto | null> {
    const subscription = await this.subscriptionRepository.findOne({
      where: {
        userId,
        status: In([
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.TRIALING,
          SubscriptionStatus.PAST_DUE,
        ]),
      },
      relations: ['plan'],
      order: { createdAt: 'DESC' },
    });

    return subscription ? this.toDto(subscription) : null;
  }

  /**
   * Get user's subscription with usage statistics
   * Note: This method returns estimated values for credits.
   * Actual credit balance should be fetched from CreditService separately.
   */
  async getSubscriptionWithUsage(userId: string): Promise<SubscriptionWithUsageDto | null> {
    const subscription = await this.subscriptionRepository.findOne({
      where: {
        userId,
        status: In([
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.TRIALING,
          SubscriptionStatus.PAST_DUE,
        ]),
      },
      relations: ['plan'],
      order: { createdAt: 'DESC' },
    });

    if (!subscription) {
      return null;
    }

    // Note: Credit balance and usage should be fetched separately from CreditService
    // to avoid circular dependency. Frontend should make two API calls:
    // 1. GET /subscriptions/current/usage (this endpoint)
    // 2. GET /credits/balance (separate endpoint)
    const monthlyLimit = subscription.plan.monthlyCredits;

    // Calculate days until renewal
    const now = new Date();
    const daysUntilRenewal = Math.max(
      0,
      Math.ceil((subscription.currentPeriodEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
    );

    const dto = this.toDto(subscription) as SubscriptionWithUsageDto;
    dto.creditsUsed = 0; // Frontend should fetch from CreditService
    dto.creditsRemaining = 0; // Frontend should fetch from CreditService
    dto.monthlyLimit = monthlyLimit;
    dto.usagePercent = 0; // Frontend should calculate
    dto.daysUntilRenewal = daysUntilRenewal;

    return dto;
  }

  /**
   * Create a new subscription (upgrade from free or initial subscription)
   *
   * #419: Wrap subscription save and pre-flight checks in a transaction with
   * pessimistic_write lock to prevent two concurrent calls from both passing the
   * "no active paid subscription" guard and creating duplicate subscriptions.
   * The SubscriptionCreatedEvent (which triggers credit grants) is emitted only
   * after the transaction commits, so credits are never granted on a rolled-back save.
   */
  async createSubscription(userId: string, dto: CreateSubscriptionDto): Promise<SubscriptionDto> {
    // Get the plan outside the transaction (read-only, no lock needed)
    const plan = await this.getPlanByType(dto.planType);
    const billingInterval = dto.billingInterval || BillingInterval.MONTHLY;

    // For free plan, short-circuit without transaction
    if (plan.type === PlanType.FREE) {
      const existingSubscription = await this.getCurrentSubscription(userId);
      if (existingSubscription) {
        return existingSubscription;
      }
    }

    const saved = await this.dataSource.transaction(async manager => {
      // #1181: advisory lock — setLock('pessimistic_write') + leftJoinAndSelect 조합은
      // PG가 거부함 ("FOR UPDATE cannot be applied to the nullable side of an outer join")
      const existingRows = await withAdvisoryLock(manager, `subscription:create:${userId}`, () =>
        manager
          .getRepository(Subscription)
          .createQueryBuilder('subscription')
          .leftJoinAndSelect('subscription.plan', 'plan')
          .where('subscription.userId = :userId', { userId })
          .andWhere('subscription.status IN (:...statuses)', {
            statuses: [
              SubscriptionStatus.ACTIVE,
              SubscriptionStatus.TRIALING,
              SubscriptionStatus.PAST_DUE,
            ],
          })
          .getMany(),
      );

      const existingSubscription = existingRows.length > 0 ? existingRows[0] : null;

      if (existingSubscription && existingSubscription.plan.type !== PlanType.FREE) {
        throw new ConflictException(
          'User already has an active subscription. Use changePlan to upgrade/downgrade.',
        );
      }

      // Cancel existing free subscription if upgrading
      if (existingSubscription && existingSubscription.plan.type === PlanType.FREE) {
        await manager.update(Subscription, existingSubscription.id, {
          status: SubscriptionStatus.EXPIRED,
          canceledAt: new Date(),
          cancellationReason: CancellationReason.DOWNGRADE,
        });
      }

      // Calculate period dates
      const now = new Date();
      const isTrial = dto.trial && plan.type !== PlanType.FREE;
      const trialDays = dto.trialDays ?? 14;
      const periodEnd = isTrial
        ? new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000)
        : this.calculatePeriodEnd(now, billingInterval);

      const subscription = manager.getRepository(Subscription).create({
        userId,
        planId: plan.id,
        status: isTrial ? SubscriptionStatus.TRIALING : SubscriptionStatus.ACTIVE,
        billingInterval,
        currentPeriodStart: now,
        currentPeriodEnd:
          plan.type === PlanType.FREE
            ? new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000)
            : periodEnd,
        trialEnd: isTrial ? periodEnd : null,
        autoRenew: plan.type !== PlanType.FREE,
        metadata: dto.promoCode ? { promoCode: dto.promoCode } : null,
      });

      return manager.save(Subscription, subscription);
    });

    // Emit subscription created event AFTER transaction commits (#419: atomic guarantee)
    // CreditModule listens to this event and grants credits — must not fire on rollback.
    this.eventEmitter.emit(
      SubscriptionEventType.CREATED,
      new SubscriptionCreatedEvent({
        subscriptionId: saved.id,
        userId,
        status: saved.status,
        planType: plan.type,
        monthlyCredits: plan.monthlyCredits,
        timestamp: new Date(),
      }),
    );

    this.logger.log(`Subscription created: ${saved.id} for user ${userId}, plan: ${plan.type}`);

    // Reload with plan relation
    const result = await this.subscriptionRepository.findOne({
      where: { id: saved.id },
      relations: ['plan'],
    });

    return this.toDto(result!);
  }

  /**
   * Change subscription plan (upgrade or downgrade)
   *
   * #534: DataSource.transaction + pessimistic_write lock으로 동시 플랜 변경 방지.
   * 두 요청이 동시에 들어와도 lock으로 직렬화되므로 상태 불일치를 막는다.
   */
  async changePlan(userId: string, dto: ChangePlanDto): Promise<SubscriptionDto> {
    const newPlan = await this.getPlanByType(dto.newPlanType);

    const result = await this.dataSource.transaction(async manager => {
      // #1181: advisory lock — setLock + leftJoinAndSelect PG 거부 방지
      const currentSubscription = await withAdvisoryLock(
        manager,
        `subscription:changePlan:${userId}`,
        () =>
          manager
            .getRepository(Subscription)
            .createQueryBuilder('subscription')
            .leftJoinAndSelect('subscription.plan', 'plan')
            .where('subscription.userId = :userId', { userId })
            .andWhere('subscription.status IN (:...statuses)', {
              statuses: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING],
            })
            .getOne(),
      );

      if (!currentSubscription) {
        throw new NotFoundException('No active subscription found');
      }

      if (currentSubscription.plan.type === newPlan.type) {
        throw new BadRequestException('Already on this plan');
      }

      const isUpgrade = this.isPlanUpgrade(currentSubscription.plan.type, newPlan.type);
      const billingInterval = dto.billingInterval || currentSubscription.billingInterval;

      if (dto.immediate || isUpgrade) {
        const oldPlanType = currentSubscription.plan.type;
        const creditsDiff = newPlan.monthlyCredits - currentSubscription.plan.monthlyCredits;

        currentSubscription.planId = newPlan.id;
        currentSubscription.plan = newPlan;
        currentSubscription.billingInterval = billingInterval;

        await manager.save(Subscription, currentSubscription);

        return { currentSubscription, oldPlanType, creditsDiff, scheduled: false };
      }

      // Downgrade at period end
      currentSubscription.metadata = {
        ...currentSubscription.metadata,
        pendingPlanChange: {
          newPlanType: dto.newPlanType,
          newBillingInterval: billingInterval,
          effectiveDate: currentSubscription.currentPeriodEnd.toISOString(),
        },
      };

      await manager.save(Subscription, currentSubscription);

      return { currentSubscription, scheduled: true, newPlan };
    });

    if (!result.scheduled) {
      const { currentSubscription, oldPlanType, creditsDiff } = result;
      // #362: Emit plan changed event AFTER DB transaction completes.
      // Use try-catch so credit grant failure doesn't roll back the plan change
      // (the DB state is already committed; credit is a downstream side-effect).
      try {
        await this.eventEmitter.emitAsync(
          SubscriptionEventType.PLAN_CHANGED,
          new SubscriptionPlanChangedEvent({
            subscriptionId: currentSubscription.id,
            userId,
            status: currentSubscription.status,
            planType: newPlan.type,
            oldPlanType: oldPlanType!,
            newPlanType: newPlan.type,
            creditsDiff: creditsDiff!,
            timestamp: new Date(),
          }),
        );
      } catch (emitError) {
        // Credit grant failure should not propagate to the caller —
        // the plan change is already committed. CreditEventListener retry will handle it.
        this.logger.error(
          `Plan changed event handler failed for subscription ${currentSubscription.id}: ${emitError instanceof Error ? emitError.message : String(emitError)}`,
        );
      }
      this.logger.log(`Subscription ${currentSubscription.id} changed to ${newPlan.type}`);
    } else {
      this.logger.log(
        `Subscription ${result.currentSubscription.id} scheduled to change to ${newPlan.type} at period end`,
      );
    }

    return this.toDto(result.currentSubscription);
  }

  /**
   * Cancel subscription
   *
   * #535: 트랜잭션 내에서 pessimistic_write lock으로 상태 확인 후 취소 처리.
   * 이미 취소된 구독에 대한 중복 취소 요청은 ConflictException으로 거부한다.
   */
  async cancelSubscription(userId: string, dto: CancelSubscriptionDto): Promise<SubscriptionDto> {
    const freePlan = dto.immediate ? await this.getPlanByType(PlanType.FREE) : null;

    const subscription = await this.dataSource.transaction(async manager => {
      // #1181: advisory lock — setLock + leftJoinAndSelect PG 거부 방지
      const sub = await withAdvisoryLock(manager, `subscription:cancel:${userId}`, () =>
        manager
          .getRepository(Subscription)
          .createQueryBuilder('subscription')
          .leftJoinAndSelect('subscription.plan', 'plan')
          .where('subscription.userId = :userId', { userId })
          .andWhere('subscription.status IN (:...statuses)', {
            statuses: [
              SubscriptionStatus.ACTIVE,
              SubscriptionStatus.TRIALING,
              SubscriptionStatus.PAST_DUE,
              SubscriptionStatus.CANCELED,
              SubscriptionStatus.EXPIRED,
            ],
          })
          .orderBy('subscription.createdAt', 'DESC')
          .getOne(),
      );

      if (!sub) {
        throw new NotFoundException('No active subscription found');
      }

      // 이미 취소/만료된 구독이면 ConflictException
      if (sub.status === SubscriptionStatus.CANCELED || sub.status === SubscriptionStatus.EXPIRED) {
        throw new ConflictException('Subscription is already cancelled or expired');
      }

      // Can't cancel free plan
      if (sub.plan.type === PlanType.FREE) {
        throw new BadRequestException('Cannot cancel free plan');
      }

      const now = new Date();

      if (dto.immediate) {
        sub.status = SubscriptionStatus.EXPIRED;
        sub.canceledAt = now;
        sub.cancelAt = now;
        sub.cancellationReason = CancellationReason.USER_REQUESTED;
        sub.autoRenew = false;
      } else {
        sub.status = SubscriptionStatus.CANCELED;
        sub.canceledAt = now;
        sub.cancelAt = sub.currentPeriodEnd;
        sub.cancellationReason = CancellationReason.USER_REQUESTED;
        sub.autoRenew = false;
      }

      if (dto.reason) {
        sub.metadata = {
          ...sub.metadata,
          cancellationFeedback: dto.reason,
        };
      }

      await manager.save(Subscription, sub);
      return sub;
    });

    // Immediate cancellation: create free subscription outside transaction
    // (createFreeSubscription has its own save; keep it outside to avoid nested tx issues)
    if (dto.immediate && freePlan) {
      await this.createFreeSubscription(userId, freePlan);
    }

    // Emit subscription cancelled event
    this.eventEmitter.emit(
      SubscriptionEventType.CANCELLED,
      new SubscriptionCancelledEvent({
        subscriptionId: subscription.id,
        userId,
        status: subscription.status,
        planType: subscription.plan.type,
        immediate: dto.immediate || false,
        reason: dto.reason,
        timestamp: new Date(),
      }),
    );

    this.logger.log(
      `Subscription ${subscription.id} cancelled${dto.immediate ? ' immediately' : ' at period end'}`,
    );

    return this.toDto(subscription);
  }

  /**
   * Update subscription settings
   */
  async updateSubscription(userId: string, dto: UpdateSubscriptionDto): Promise<SubscriptionDto> {
    const subscription = await this.subscriptionRepository.findOne({
      where: {
        userId,
        status: In([SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING]),
      },
      relations: ['plan'],
    });

    if (!subscription) {
      throw new NotFoundException('No active subscription found');
    }

    if (dto.autoRenew !== undefined) {
      subscription.autoRenew = dto.autoRenew;
    }

    await this.subscriptionRepository.save(subscription);

    return this.toDto(subscription);
  }

  /**
   * Reactivate a cancelled subscription

   */
  async reactivateSubscription(userId: string): Promise<SubscriptionDto> {
    // #665 / #1181: advisory lock — setLock + leftJoinAndSelect PG 거부 방지
    return this.dataSource.transaction(async manager => {
      const subscription = await withAdvisoryLock(
        manager,
        `subscription:reactivate:${userId}`,
        () =>
          manager
            .getRepository(Subscription)
            .createQueryBuilder('sub')
            .leftJoinAndSelect('sub.plan', 'plan')
            .where('sub.userId = :userId AND sub.status = :status', {
              userId,
              status: SubscriptionStatus.CANCELED,
            })
            .getOne(),
      );

      if (!subscription) {
        throw new NotFoundException('No cancelled subscription found');
      }

      const now = new Date();
      if (subscription.cancelAt && subscription.cancelAt < now) {
        throw new BadRequestException('Subscription has already expired');
      }

      subscription.status = SubscriptionStatus.ACTIVE;
      subscription.canceledAt = null;
      subscription.cancelAt = null;
      subscription.cancellationReason = null;
      subscription.autoRenew = true;

      await manager.save(subscription);

      this.logger.log(`Subscription ${subscription.id} reactivated`);

      return this.toDto(subscription);
    });
  }

  /**
   * Get subscription history for a user
   */
  async getSubscriptionHistory(
    userId: string,
    query: QuerySubscriptionsDto,
  ): Promise<SubscriptionHistoryDto> {
    const {
      page,
      limit,
      offset: skip,
    } = PaginationHelper.normalizeParams({
      page: query.page,
      limit: query.limit,
    });

    const whereClause: { userId: string; status?: SubscriptionStatus } = { userId };
    if (query.status) {
      whereClause.status = query.status as SubscriptionStatus;
    }

    const [items, total] = await this.subscriptionRepository.findAndCount({
      where: whereClause,
      relations: ['plan'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    } as never);

    return {
      items: items.map(s => this.toDto(s)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Check whether a user is eligible to start a free trial.
   *
   * Returns canStartTrial=false when:
   * - User has an active paid subscription
   * - User has a currently running trial
   * - User has ever used a trial (trialEnd is set on any historical subscription)
   */
  async getTrialStatus(userId: string): Promise<TrialStatusDto> {
    const current = await this.getCurrentSubscription(userId);

    // Already on a paid plan
    if (current && current.plan.type !== PlanType.FREE) {
      if (current.status === SubscriptionStatus.TRIALING) {
        const trialEnd = current.trialEnd!;
        const daysRemaining = Math.max(
          0,
          Math.ceil((trialEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
        );
        return { canStartTrial: false, reason: 'trial_active', trialEnd, daysRemaining };
      }
      return { canStartTrial: false, reason: 'already_subscribed' };
    }

    // Check if trial was ever used (active or historical)
    const previousTrial = await this.subscriptionRepository.findOne({
      where: [
        { userId, status: SubscriptionStatus.TRIALING },
        { userId, trialEnd: Not(IsNull()) },
      ],
    });

    if (previousTrial) {
      if (previousTrial.status === SubscriptionStatus.TRIALING && previousTrial.trialEnd) {
        const daysRemaining = Math.max(
          0,
          Math.ceil((previousTrial.trialEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
        );
        return {
          canStartTrial: false,
          reason: 'trial_active',
          trialEnd: previousTrial.trialEnd,
          daysRemaining,
        };
      }
      return { canStartTrial: false, reason: 'trial_used' };
    }

    return { canStartTrial: true, trialDays: 14 };
  }

  /**
   * Start a free Pro trial for a user.
   *
   * Rules:
   * - One trial per user lifetime (enforced via trialEnd history check)
   * - Not allowed if user already has a paid subscription
   * - Grants full Pro credits immediately via SubscriptionCreatedEvent
   * - Trial does NOT auto-renew (autoRenew: false)
   * - Scheduler expires the trial via processExpiredSubscriptions()
   *
   * #663: Wrap eligibility check + trial creation in a transaction with
   * pessimistic_write lock to prevent concurrent requests from both passing
   * the "no previous trial" guard and creating duplicate trials.
   */
  async startTrial(userId: string, dto: StartTrialDto = {}): Promise<SubscriptionDto> {
    const trialDays = dto.trialDays ?? 14;
    const proPlan = await this.getPlanByType(PlanType.PRO);

    const saved = await this.dataSource.transaction(async manager => {
      // userId-scoped advisory lock to serialize concurrent trial starts.
      // Cannot use SELECT FOR UPDATE with leftJoinAndSelect — PostgreSQL rejects
      // FOR UPDATE on the nullable side of an outer join.
      const existingRows = await withAdvisoryLock(
        manager,
        `subscription:startTrial:${userId}`,
        () =>
          manager
            .getRepository(Subscription)
            .createQueryBuilder('subscription')
            .leftJoinAndSelect('subscription.plan', 'plan')
            .where('subscription.userId = :userId', { userId })
            .getMany(),
      );

      // Check for active paid subscription
      const activePaid = existingRows.find(
        s =>
          [
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.TRIALING,
            SubscriptionStatus.PAST_DUE,
          ].includes(s.status) && s.plan.type !== PlanType.FREE,
      );
      if (activePaid) {
        if (activePaid.status === SubscriptionStatus.TRIALING) {
          throw new ConflictException('Trial is already active');
        }
        throw new ConflictException('Cannot start trial: already has an active paid subscription');
      }

      // Check if trial was ever used (any row with trialEnd set)
      const previousTrial = existingRows.find(s => s.trialEnd !== null);
      if (previousTrial) {
        if (previousTrial.status === SubscriptionStatus.TRIALING) {
          throw new ConflictException('Trial is already active');
        }
        throw new ConflictException('Free trial has already been used');
      }

      // Expire existing FREE subscription
      const existingFree = existingRows.find(
        s =>
          [
            SubscriptionStatus.ACTIVE,
            SubscriptionStatus.TRIALING,
            SubscriptionStatus.PAST_DUE,
          ].includes(s.status) && s.plan.type === PlanType.FREE,
      );
      if (existingFree) {
        await manager.update(Subscription, existingFree.id, {
          status: SubscriptionStatus.EXPIRED,
          canceledAt: new Date(),
          cancellationReason: CancellationReason.DOWNGRADE,
        });
      }

      const now = new Date();
      const trialEnd = new Date(now);
      trialEnd.setDate(trialEnd.getDate() + trialDays);

      const subscription = manager.getRepository(Subscription).create({
        userId,
        planId: proPlan.id,
        status: SubscriptionStatus.TRIALING,
        billingInterval: BillingInterval.MONTHLY,
        currentPeriodStart: now,
        currentPeriodEnd: trialEnd,
        trialEnd,
        autoRenew: false,
      });

      return manager.save(Subscription, subscription);
    });

    // Emit CREATED event AFTER transaction commits → CreditEventListener grants Pro monthly credits
    this.eventEmitter.emit(
      SubscriptionEventType.CREATED,
      new SubscriptionCreatedEvent({
        subscriptionId: saved.id,
        userId,
        status: saved.status,
        planType: PlanType.PRO,
        monthlyCredits: proPlan.monthlyCredits,
        timestamp: new Date(),
      }),
    );

    this.logger.log(
      `Trial started: user=${userId}, days=${trialDays}, expires=${saved.trialEnd?.toISOString()}`,
    );

    const result = await this.subscriptionRepository.findOne({
      where: { id: saved.id },
      relations: ['plan'],
    });

    return this.toDto(result!);
  }

  /**
   * Renew subscription (called by scheduler or payment webhook)
   *
  /**
   * Find an active/past-due subscription by TossPayments billingKey.
   * Used by the BILLING_EXECUTED webhook handler to resolve which subscription
   * is being auto-charged.
   */
  async findByBillingKey(billingKey: string): Promise<Subscription | null> {
    return this.subscriptionRepository.findByBillingKey(billingKey);
  }

  /**
   * #668: pessimistic_write lock prevents concurrent renewal requests from
   * both reading the same period and creating duplicate renewals.
   */
  async renewSubscription(subscriptionId: string): Promise<void> {
    const { subscription, newPeriodEnd } = await this.dataSource.transaction(async manager => {
      // #1181: advisory lock — setLock + leftJoinAndSelect PG 거부 방지
      const sub = await withAdvisoryLock(manager, `subscription:renew:${subscriptionId}`, () =>
        manager
          .getRepository(Subscription)
          .createQueryBuilder('subscription')
          .leftJoinAndSelect('subscription.plan', 'plan')
          .where('subscription.id = :id', { id: subscriptionId })
          .getOne(),
      );

      if (!sub) {
        throw new NotFoundException('Subscription not found');
      }

      const now = new Date();
      const periodEnd = this.calculatePeriodEnd(now, sub.billingInterval);

      sub.currentPeriodStart = now;
      sub.currentPeriodEnd = periodEnd;
      sub.status = SubscriptionStatus.ACTIVE;

      await manager.save(Subscription, sub);

      return { subscription: sub, newPeriodEnd: periodEnd };
    });

    // Emit subscription renewed event AFTER transaction commits
    this.eventEmitter.emit(
      SubscriptionEventType.RENEWED,
      new SubscriptionRenewedEvent({
        subscriptionId: subscription.id,
        userId: subscription.userId,
        status: subscription.status,
        planType: subscription.plan.type,
        monthlyCredits: subscription.plan.monthlyCredits,
        periodEnd: newPeriodEnd,
        timestamp: new Date(),
      }),
    );

    this.logger.log(`Subscription ${subscriptionId} renewed until ${newPeriodEnd}`);
  }

  /**
   * Process expired subscriptions (called by scheduler)
   */
  async processExpiredSubscriptions(): Promise<number> {
    const now = new Date();
    const pastDueGraceCutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    // Find subscriptions that should expire (use LessThanOrEqual for time-based comparison)
    const expiring = await this.subscriptionRepository.findExpiredOrExpiring({
      canceledStatuses: [SubscriptionStatus.CANCELED],
      cancelAtCutoff: LessThanOrEqual(now) as never,
      activeStatuses: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE],
      currentPeriodEndCutoff: LessThanOrEqual(now) as never,
      pastDueGraceCutoff: LessThanOrEqual(pastDueGraceCutoff) as never,
    });

    // #365: Fetch free plan once outside the loop — getPlanByType throws NotFoundException
    // if the FREE plan is missing, which would abort the entire scheduler run.
    // Fetching here lets us catch that failure before processing any subscriptions.
    let freePlan: SubscriptionPlan;
    try {
      freePlan = await this.getPlanByType(PlanType.FREE);
    } catch (error) {
      this.logger.error(
        `processExpiredSubscriptions aborted — FREE plan not found: ${error instanceof Error ? error.message : error}`,
      );
      return 0;
    }

    for (const subscription of expiring) {
      try {
        if (subscription.status === SubscriptionStatus.PAST_DUE && subscription.autoRenew) {
          subscription.autoRenew = false;
          subscription.canceledAt = now;
          subscription.cancelAt = now;
          subscription.cancellationReason = CancellationReason.PAYMENT_FAILED;
        }
        subscription.status = SubscriptionStatus.EXPIRED;
        await this.subscriptionRepository.save(subscription);

        // Emit subscription expired event
        const plan = await this.planRepository.findOne({ where: { id: subscription.planId } });
        if (plan) {
          this.eventEmitter.emit(
            SubscriptionEventType.EXPIRED,
            new SubscriptionExpiredEvent({
              subscriptionId: subscription.id,
              userId: subscription.userId,
              status: subscription.status,
              planType: plan.type,
              timestamp: new Date(),
            }),
          );
        }

        // Create free subscription for the user
        await this.createFreeSubscription(subscription.userId, freePlan);

        this.logger.log(`Subscription ${subscription.id} expired, user downgraded to free`);
      } catch (error) {
        this.logger.error(
          `Failed to process expired subscription ${subscription.id} (userId=${subscription.userId}): ${error instanceof Error ? error.message : error}`,
        );
        // Continue processing remaining subscriptions
      }
    }

    return expiring.length;
  }

  /**
   * Process expired trials — called by scheduler daily
   */
  async processExpiredTrials(): Promise<number> {
    const now = new Date();
    const expiredTrials = await this.subscriptionRepository.findExpiredTrials(now);

    for (const sub of expiredTrials) {
      sub.status = SubscriptionStatus.EXPIRED;
      await this.subscriptionRepository.save(sub);

      this.eventEmitter.emit(
        SubscriptionEventType.EXPIRED,
        new SubscriptionExpiredEvent({
          subscriptionId: sub.id,
          userId: sub.userId,
          status: sub.status,
          planType: sub.plan.type,
          timestamp: new Date(),
        }),
      );

      const freePlan = await this.getPlanByType(PlanType.FREE);
      await this.createFreeSubscription(sub.userId, freePlan);
      this.logger.log(`Trial expired for subscription ${sub.id}, user downgraded to free`);
    }

    return expiredTrials.length;
  }

  /**
   * Get active subscriptions for monthly credit grant
   */
  async getActiveSubscriptionsForCreditGrant(): Promise<
    Array<{ userId: string; subscriptionId: string; planType: PlanType; monthlyCredits: number }>
  > {
    const subscriptions = await this.subscriptionRepository.findAll({
      where: { status: In([SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING]) },
      relations: ['plan'],
    });

    return subscriptions
      .filter(s => s.plan.monthlyCredits > 0)
      .map(s => ({
        userId: s.userId,
        subscriptionId: s.id,
        planType: s.plan.type,
        monthlyCredits: s.plan.monthlyCredits,
      }));
  }

  // Private helper methods

  private async createFreeSubscription(userId: string, freePlan: SubscriptionPlan): Promise<void> {
    const now = new Date();
    try {
      const existingFree = await this.subscriptionRepository.findOne({
        where: {
          userId,
          planId: freePlan.id,
          status: In([SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING]),
        },
      });

      if (existingFree) {
        this.logger.log(`Free subscription already exists for user ${userId}, skip create`);
        return;
      }

      const freeSubscription = this.subscriptionRepository.createEntity({
        userId,
        planId: freePlan.id,
        status: SubscriptionStatus.ACTIVE,
        billingInterval: BillingInterval.MONTHLY,
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000),
        autoRenew: false,
      });
      await this.subscriptionRepository.save(freeSubscription);
      this.logger.log(`Free subscription created for user ${userId}, planId: ${freePlan.id}`);
    } catch (error) {
      this.logger.error(
        `Failed to save free subscription for user ${userId}: ${error instanceof Error ? error.message : error}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException(
        `Unable to create free subscription for user ${userId}`,
      );
    }
  }

  private calculatePeriodEnd(start: Date, interval: BillingInterval): Date {
    const end = new Date(start);
    if (interval === BillingInterval.YEARLY) {
      end.setFullYear(end.getFullYear() + 1);
    } else {
      end.setMonth(end.getMonth() + 1);
    }
    return end;
  }

  private isPlanUpgrade(currentType: PlanType, newType: PlanType): boolean {
    const order: Record<PlanType, number> = {
      [PlanType.FREE]: 0,
      [PlanType.PRO]: 1,
      [PlanType.TEAM]: 1,
      [PlanType.ENTERPRISE]: 2,
    };
    return order[newType] > order[currentType];
  }

  private toDto(subscription: Subscription): SubscriptionDto {
    return {
      id: subscription.id,
      userId: subscription.userId,
      plan: this.toPlanDto(subscription.plan),
      status: subscription.status,
      billingInterval: subscription.billingInterval,
      currentPeriodStart: subscription.currentPeriodStart,
      currentPeriodEnd: subscription.currentPeriodEnd,
      autoRenew: subscription.autoRenew,
      canceledAt: subscription.canceledAt || undefined,
      cancelAt: subscription.cancelAt || undefined,
      trialEnd: subscription.trialEnd || undefined,
      createdAt: subscription.createdAt,
    };
  }

  private toPlanDto(plan: SubscriptionPlan): SubscriptionPlanDto {
    return {
      id: plan.id,
      type: plan.type,
      name: plan.name,
      description: plan.description || undefined,
      monthlyPriceKrw: plan.monthlyPriceKrw,
      yearlyPriceKrw: plan.yearlyPriceKrw,
      monthlyCredits: plan.monthlyCredits,
      features: plan.features,
      isActive: plan.isActive,
    };
  }
}
