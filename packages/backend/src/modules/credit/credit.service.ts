import { Injectable, Logger, BadRequestException, Inject } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { User } from '../../entities/user.entity';
import { CreditTransaction, CreditTransactionType } from '../../entities/credit-transaction.entity';
import { Subscription, SubscriptionStatus } from '../../entities/subscription.entity';
import {
  CREDIT_USER_REPOSITORY,
  CREDIT_TRANSACTION_REPOSITORY,
  CREDIT_SUBSCRIPTION_REPOSITORY,
  ICreditUserRepository,
  ICreditTransactionRepository,
  ICreditSubscriptionRepository,
} from './repositories';
import {
  TransactionQueryDto,
  TransactionType,
  TransactionSortOrder,
  CreditTransactionDto,
  UsagePeriod,
} from './dto';
import {
  CreditEventType,
  CreditDeductedEvent,
  CreditAddedEvent,
  CreditLowBalanceEvent,
} from '../../common/events';
import { PaginationHelper, PaginatedResult } from '../../common/pagination';

/**
 * Usage statistics interface
 */
export interface UsageStats {
  totalCreditsUsed: number;
  totalGenerations: number;
  successfulGenerations: number;
  failedGenerations: number;
  byDiagramType: Array<{
    diagramType: string;
    count: number;
    creditsUsed: number;
  }>;
  dailyUsage: Array<{
    date: string;
    creditsUsed: number;
    generationCount: number;
  }>;
}

/**
 * Credit Service
 *
 * Manages user credits with DB-persisted transactions (#124).
 * Uses atomic UPDATE ... WHERE credits >= :amount for concurrency safety.
 */
@Injectable()
export class CreditService {
  private readonly logger = new Logger(CreditService.name);

  // Credit tier configurations
  private readonly tiers = {
    free: { monthlyLimit: 100, lowBalanceThreshold: 10 },
    pro: { monthlyLimit: 500, lowBalanceThreshold: 50 },
    enterprise: { monthlyLimit: 2000, lowBalanceThreshold: 200 },
  };

  constructor(
    @Inject(CREDIT_USER_REPOSITORY)
    private readonly userRepository: ICreditUserRepository,
    @Inject(CREDIT_TRANSACTION_REPOSITORY)
    private readonly txRepository: ICreditTransactionRepository,
    @Inject(CREDIT_SUBSCRIPTION_REPOSITORY)
    private readonly subscriptionRepository: ICreditSubscriptionRepository,
    private readonly eventEmitter: EventEmitter2,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Get user's current credit balance
   */
  async getBalance(userId: string): Promise<number> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: { id: true, credits: true },
    });

    if (!user) {
      throw new BadRequestException(`User not found: ${userId}`);
    }

    return user.credits;
  }

  /**
   * Check if user has enough credits
   */
  async hasEnoughCredits(userId: string, amount: number): Promise<boolean> {
    const balance = await this.getBalance(userId);
    return balance >= amount;
  }

  /**
   * Deduct credits from user's balance with atomic concurrency control.
   *
   * #420: Wrap the atomic UPDATE and the transaction-log INSERT in a single
   * DataSource.transaction so both succeed or both roll back together.
   * The credit UPDATE uses a conditional WHERE (credits >= amount) for
   * optimistic concurrency control; if it fails the transaction rolls back
   * before the CreditTransaction row is written.
   */
  async deductCredits(
    userId: string,
    amount: number,
    reason: string,
    metadata?: Record<string, unknown>,
  ): Promise<CreditTransactionDto> {
    if (amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }

    const { saved, newBalance } = await this.dataSource.transaction(async manager => {
      // Atomic deduct: fails if credits < amount (concurrency-safe)
      const result = await manager
        .createQueryBuilder()
        .update(User)
        .set({ credits: () => 'credits - :amount' })
        .setParameter('amount', amount)
        .where('id = :id AND credits >= :amount', { id: userId, amount })
        .execute();

      if (result.affected === 0) {
        // Distinguish: user not found vs insufficient credits
        const user = await manager.findOne(User, {
          where: { id: userId },
          select: ['id', 'credits'],
        });
        if (!user) {
          throw new BadRequestException(`User not found: ${userId}`);
        }
        throw new BadRequestException('Insufficient credits');
      }

      // Read updated balance within the same transaction
      const updatedUser = await manager.findOne(User, {
        where: { id: userId },
        select: ['id', 'credits'],
      });
      if (!updatedUser) {
        throw new BadRequestException(`User not found after deduction: ${userId}`);
      }
      const balance = updatedUser.credits;

      // Persist transaction log atomically with the balance update
      const tx = manager.getRepository(CreditTransaction).create({
        userId,
        type: CreditTransactionType.DEDUCTION,
        amount: -amount,
        balanceAfter: balance,
        reason,
        metadata: metadata ?? null,
        referenceId: (metadata?.taskId as string) ?? null,
        referenceType: metadata?.taskId ? 'generation_task' : null,
      });
      const txSaved = await manager.getRepository(CreditTransaction).save(tx);

      return { saved: txSaved, newBalance: balance };
    });

    // Emit events after transaction commits
    this.eventEmitter.emit(
      CreditEventType.DEDUCTED,
      new CreditDeductedEvent({
        userId,
        amount,
        balanceAfter: newBalance,
        reason,
        metadata,
        timestamp: new Date(),
      }),
    );

    const lowBalanceThreshold = 10;
    if (newBalance < lowBalanceThreshold) {
      this.eventEmitter.emit(
        CreditEventType.LOW_BALANCE,
        new CreditLowBalanceEvent({
          userId,
          amount,
          balanceAfter: newBalance,
          reason: 'Low credit balance',
          threshold: lowBalanceThreshold,
          timestamp: new Date(),
        }),
      );
    }

    this.logger.log(`Deducted ${amount} credits from user ${userId}. New balance: ${newBalance}`);

    return this.mapToDto(saved);
  }

  /**
   * Add credits to user's balance
   *
   * #420: Wrap the atomic UPDATE and the transaction-log INSERT in a single
   * DataSource.transaction so both succeed or both roll back together.
   */
  async addCredits(
    userId: string,
    amount: number,
    reason: string,
    type: TransactionType = TransactionType.ADDITION,
    metadata?: Record<string, unknown>,
  ): Promise<CreditTransactionDto> {
    if (amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }

    const { saved, newBalance } = await this.dataSource.transaction(async manager => {
      // Atomic add
      const result = await manager
        .createQueryBuilder()
        .update(User)
        .set({ credits: () => 'credits + :amount' })
        .setParameter('amount', amount)
        .where('id = :id', { id: userId })
        .execute();

      if (result.affected === 0) {
        throw new BadRequestException(`User not found: ${userId}`);
      }

      const updatedUser = await manager.findOne(User, {
        where: { id: userId },
        select: ['id', 'credits'],
      });
      if (!updatedUser) {
        throw new BadRequestException(`User not found after credit add: ${userId}`);
      }
      const balance = updatedUser.credits;

      // Persist transaction log atomically with the balance update
      const tx = manager.getRepository(CreditTransaction).create({
        userId,
        type: type as unknown as CreditTransactionType,
        amount,
        balanceAfter: balance,
        reason,
        metadata: metadata ?? null,
        referenceId: (metadata?.taskId as string) ?? null,
        referenceType: metadata?.taskId ? 'generation_task' : null,
      });
      const txSaved = await manager.getRepository(CreditTransaction).save(tx);

      return { saved: txSaved, newBalance: balance };
    });

    // Emit event after transaction commits
    this.eventEmitter.emit(
      CreditEventType.ADDED,
      new CreditAddedEvent({
        userId,
        amount,
        balanceAfter: newBalance,
        reason,
        metadata,
        timestamp: new Date(),
      }),
    );

    this.logger.log(`Added ${amount} credits to user ${userId}. New balance: ${newBalance}`);

    return this.mapToDto(saved);
  }

  /**
   * Get user's transaction history from DB
   */
  async getTransactions(
    userId: string,
    query: TransactionQueryDto,
  ): Promise<PaginatedResult<CreditTransactionDto>> {
    const { page, limit, offset } = PaginationHelper.normalizeParams({
      page: query.page,
      limit: query.limit,
    });

    const order = query.sortOrder === TransactionSortOrder.ASC ? 'ASC' : 'DESC';
    const [items, total] = await this.txRepository.findTransactionHistory({
      userId,
      type: query.type,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      sortOrder: order,
      offset,
      limit,
    });

    return {
      items: items.map(t => this.mapToDto(t)),
      ...PaginationHelper.buildOffsetMeta(total, page, limit),
    };
  }

  /**
   * Get user's usage statistics from DB
   */
  async getUsageStats(userId: string, period: UsagePeriod): Promise<UsageStats> {
    const now = new Date();
    let periodStart: Date;

    switch (period) {
      case UsagePeriod.DAY:
        periodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      case UsagePeriod.WEEK:
        const dayOfWeek = now.getDay();
        periodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
        break;
      case UsagePeriod.MONTH:
      default:
        periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
    }

    const queryParams = {
      userId,
      type: TransactionType.DEDUCTION,
      periodStart,
      periodEnd: now,
    };

    // #1028: SQL aggregation — avoids loading all rows into memory
    const totals = await this.txRepository.getUsageTotals(queryParams);
    const byDiagramTypeRaw = await this.txRepository.getUsageByDiagramType(queryParams);
    const dailyUsageRaw = await this.txRepository.getDailyUsage(queryParams);

    const totalCreditsUsed = Number(totals?.totalCreditsUsed ?? 0);
    const totalGenerations = Number(totals?.totalGenerations ?? 0);

    return {
      totalCreditsUsed,
      totalGenerations,
      successfulGenerations: totalGenerations,
      failedGenerations: 0,
      byDiagramType: byDiagramTypeRaw.map(r => ({
        diagramType: r.diagramType,
        count: Number(r.count),
        creditsUsed: Number(r.creditsUsed),
      })),
      dailyUsage: dailyUsageRaw.map(r => ({
        date:
          typeof r.date === 'string'
            ? r.date
            : ((r.date as Date).toISOString().split('T')[0] ?? (r.date as Date).toISOString()),
        creditsUsed: Number(r.creditsUsed),
        generationCount: Number(r.generationCount),
      })),
    };
  }

  /**
   * Get user's tier information
   */
  async getTierInfo(userId: string): Promise<{
    name: string;
    monthlyLimit: number;
    usedThisMonth: number;
    remainingThisMonth: number;
    lowBalanceThreshold: number;
  }> {
    // #244: Look up actual subscription plan instead of hardcoding 'free'
    const subscription = await this.subscriptionRepository.findOne({
      where: {
        userId,
        status: SubscriptionStatus.ACTIVE,
      },
      relations: ['plan'],
      order: { createdAt: 'DESC' } as never,
    });

    const tierName = (subscription?.plan?.type as keyof typeof this.tiers) ?? 'free';
    const tierConfig = this.tiers[tierName] ?? this.tiers.free;
    const stats = await this.getUsageStats(userId, UsagePeriod.MONTH);

    return {
      name: tierName,
      monthlyLimit: tierConfig.monthlyLimit,
      usedThisMonth: stats.totalCreditsUsed,
      remainingThisMonth: Math.max(0, tierConfig.monthlyLimit - stats.totalCreditsUsed),
      lowBalanceThreshold: tierConfig.lowBalanceThreshold,
    };
  }

  /**
   * Map entity to DTO
   */
  private mapToDto(entity: CreditTransaction): CreditTransactionDto {
    return {
      id: entity.id,
      userId: entity.userId,
      type: entity.type as unknown as TransactionType,
      amount: entity.amount,
      balanceAfter: entity.balanceAfter,
      reason: entity.reason,
      metadata: entity.metadata ?? undefined,
      referenceId: entity.referenceId ?? undefined,
      referenceType: entity.referenceType ?? undefined,
      createdAt: entity.createdAt,
    };
  }

  /**
   * Initialize credits for a new user.
   * #1009: Was a no-op (log-only). Now actually grants the initial credit balance
   * so newly registered users can immediately use AI generation features.
   */
  async initializeCredits(userId: string, initialCredits: number = 100): Promise<void> {
    this.logger.log(`Initializing ${initialCredits} credits for user ${userId}`);
    await this.addCredits(
      userId,
      initialCredits,
      'Welcome credits for new user',
      TransactionType.ADDITION,
      { source: 'user_registration' },
    );
  }

  /**
   * Grant monthly subscription credits
   */
  async grantSubscriptionCredits(userId: string): Promise<CreditTransactionDto> {
    const tierInfo = await this.getTierInfo(userId);
    const amount = tierInfo.monthlyLimit;

    return this.addCredits(
      userId,
      amount,
      `Monthly subscription credits (${tierInfo.name} tier)`,
      TransactionType.SUBSCRIPTION,
      { tier: tierInfo.name },
    );
  }

  /**
   * Grant bonus credits (promotions, referrals, etc.)
   */
  async grantBonusCredits(
    userId: string,
    amount: number,
    reason: string,
  ): Promise<CreditTransactionDto> {
    return this.addCredits(userId, amount, reason, TransactionType.BONUS);
  }

  /**
   * Process a credit purchase
   */
  async processPurchase(
    userId: string,
    amount: number,
    orderId: string,
  ): Promise<CreditTransactionDto> {
    return this.addCredits(userId, amount, `Credit purchase`, TransactionType.PURCHASE, {
      orderId,
    });
  }

  /**
   * Process a refund
   */
  async processRefund(
    userId: string,
    amount: number,
    originalTransactionId: string,
    reason: string,
  ): Promise<CreditTransactionDto> {
    return this.addCredits(userId, amount, reason, TransactionType.REFUND, {
      originalTransactionId,
    });
  }
}
