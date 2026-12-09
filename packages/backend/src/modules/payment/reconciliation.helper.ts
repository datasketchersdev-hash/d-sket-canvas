import { Injectable, Logger, Inject } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { PaymentStatus, PaymentType } from '../../entities';
import { CreditTransactionType } from '../../entities/credit-transaction.entity';
import {
  PAYMENT_REPOSITORY,
  PAYMENT_CREDIT_REPOSITORY,
  PAYMENT_CREDIT_TRANSACTION_REPOSITORY,
  IPaymentRepository,
  IPaymentCreditRepository,
  IPaymentCreditTransactionRepository,
} from './repositories';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Discrepancy detected between payment records and credit balance
 */
export interface ReconciliationDiscrepancy {
  type: 'missing_credit_grant' | 'balance_mismatch' | 'unmatched_refund';
  paymentId?: string;
  userId: string;
  expectedCredits?: number;
  actualCredits?: number;
  description: string;
}

/**
 * Result of a reconciliation check
 */
export interface ReconciliationResult {
  checkedAt: Date;
  totalPaymentsChecked: number;
  discrepancies: ReconciliationDiscrepancy[];
  isHealthy: boolean;
}

/**
 * PaymentCreditReconciliationHelper (#422)
 *
 * Detects inconsistencies between payment records and credit balances.
 * Intended for use in health checks, admin dashboards, and scheduled audits.
 *
 * Checks:
 * 1. Completed credit_purchase payments that have no corresponding credit PURCHASE transaction.
 * 2. Users whose credit balance does not match the sum of their credit transactions.
 */
@Injectable()
export class PaymentCreditReconciliationHelper {
  private readonly logger = new Logger(PaymentCreditReconciliationHelper.name);

  constructor(
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository: IPaymentRepository,
    @Inject(PAYMENT_CREDIT_REPOSITORY)
    private readonly creditRepository: IPaymentCreditRepository,
    @Inject(PAYMENT_CREDIT_TRANSACTION_REPOSITORY)
    private readonly txRepository: IPaymentCreditTransactionRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Run full reconciliation check.
   * @param since - Only check payments created after this date (defaults to last 30 days)
   */
  async reconcile(since?: Date): Promise<ReconciliationResult> {
    const cutoff = since ?? new Date(Date.now() - THIRTY_DAYS_MS);
    const discrepancies: ReconciliationDiscrepancy[] = [];

    // 1. Find completed credit purchase payments without a matching PURCHASE transaction
    const completedPurchases = await this.paymentRepository.findAll({
      where: { status: PaymentStatus.COMPLETED, type: PaymentType.CREDIT_PURCHASE },
      select: { id: true, userId: true, amount: true },
    });

    // Batch-load all PURCHASE transactions for the relevant payment IDs in a single IN query (N+1 제거)
    const paymentIds = completedPurchases.map(p => p.id);
    const purchaseTxs =
      paymentIds.length > 0
        ? await this.txRepository.findAll({
            where: { type: CreditTransactionType.PURCHASE, referenceId: In(paymentIds) },
            select: { referenceId: true },
          })
        : [];
    const coveredPaymentIds = new Set(purchaseTxs.map(tx => tx.referenceId));

    for (const payment of completedPurchases) {
      if (!coveredPaymentIds.has(payment.id)) {
        this.logger.warn(
          `Reconciliation: no PURCHASE tx for completed payment ${payment.id} (user ${payment.userId})`,
        );
        discrepancies.push({
          type: 'missing_credit_grant',
          paymentId: payment.id,
          userId: payment.userId,
          description: `Completed credit purchase payment ${payment.id} has no matching PURCHASE credit transaction`,
        });
      }
    }

    // 2. Check credit balance matches sum of all transactions for users with recent activity
    // Batch: 단일 쿼리로 모든 userId의 balance와 transaction 합계를 한 번에 조회 (N+1 제거)
    const recentTxUsers: Array<{ userId: string }> = await this.dataSource.query(
      `SELECT DISTINCT user_id as "userId" FROM credit_transactions WHERE created_at >= $1`,
      [cutoff],
    );

    if (recentTxUsers.length > 0) {
      const userIds = recentTxUsers.map(r => r.userId);

      // 모든 대상 userId의 현재 크레딧 잔액을 한 번에 조회
      const credits = await this.creditRepository.findAll({
        where: { userId: In(userIds) },
        select: { userId: true, balance: true },
      });
      const creditByUserId = new Map(credits.map(c => [c.userId, c.balance]));

      // 모든 대상 userId의 트랜잭션 합계를 단일 쿼리로 조회 (GROUP BY)
      const sumRows: Array<{ userId: string; total: string }> = await this.dataSource.query(
        `SELECT user_id as "userId", COALESCE(SUM(amount), 0) as total
         FROM credit_transactions
         WHERE user_id = ANY($1::uuid[])
         GROUP BY user_id`,
        [userIds],
      );
      const expectedByUserId = new Map(sumRows.map(r => [r.userId, parseInt(r.total, 10)]));

      for (const { userId } of recentTxUsers) {
        if (!creditByUserId.has(userId)) continue;

        const actualBalance = creditByUserId.get(userId)!;
        const expectedBalance = expectedByUserId.get(userId) ?? 0;

        if (actualBalance !== expectedBalance) {
          this.logger.warn(
            `Reconciliation: balance mismatch for user ${userId}. ` +
              `actual=${actualBalance} expected=${expectedBalance}`,
          );
          discrepancies.push({
            type: 'balance_mismatch',
            userId,
            expectedCredits: expectedBalance,
            actualCredits: actualBalance,
            description: `Credit balance (${actualBalance}) does not match transaction sum (${expectedBalance})`,
          });
        }
      }
    }

    return {
      checkedAt: new Date(),
      totalPaymentsChecked: completedPurchases.length,
      discrepancies,
      isHealthy: discrepancies.length === 0,
    };
  }
}
