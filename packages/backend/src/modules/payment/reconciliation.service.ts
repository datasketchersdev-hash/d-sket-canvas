import { Injectable, Logger, BadRequestException, NotFoundException, Inject } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Payment, PaymentStatus, PaymentType } from '../../entities';
import { User } from '../../entities/user.entity';
import { Credit } from '../../entities/credit.entity';
import { CreditTransaction, CreditTransactionType } from '../../entities/credit-transaction.entity';
import { ReconciliationQueryDto } from './dto/reconciliation-query.dto';
import { AdjustCreditDto } from './dto/adjust-credit.dto';
import {
  PAYMENT_REPOSITORY,
  PAYMENT_USER_REPOSITORY,
  PAYMENT_CREDIT_REPOSITORY,
  PAYMENT_CREDIT_TRANSACTION_REPOSITORY,
  IPaymentRepository,
  IPaymentUserRepository,
  IPaymentCreditRepository,
  IPaymentCreditTransactionRepository,
} from './repositories';

/** 단일 유저의 불일치 항목 */
export interface ReconciliationDiscrepancyItem {
  userId: string;
  email: string;
  expectedCredits: number;
  actualCredits: number;
  diff: number;
  lastPaymentAt: Date | null;
}

/** 전체 reconciliation 결과 */
export interface ReconciliationReport {
  summary: {
    totalPayments: number;
    totalCreditGranted: number;
    totalCreditBalance: number;
    discrepancyCount: number;
  };
  discrepancies: ReconciliationDiscrepancyItem[];
}

/** 특정 유저의 상세 내역 */
export interface UserReconciliationDetail {
  userId: string;
  email: string;
  currentBalance: number;
  payments: Array<{
    id: string;
    amount: number;
    creditsGranted: number;
    status: PaymentStatus;
    createdAt: Date;
  }>;
  creditTransactions: Array<{
    id: string;
    type: CreditTransactionType;
    amount: number;
    balanceAfter: number;
    reason: string;
    createdAt: Date;
  }>;
  expectedBalance: number;
}

/** 수동 조정 결과 */
export interface AdjustCreditResult {
  userId: string;
  previousBalance: number;
  newBalance: number;
  adjustment: number;
  reason: string;
  transactionId: string;
}

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository: IPaymentRepository,
    @Inject(PAYMENT_USER_REPOSITORY)
    private readonly userRepository: IPaymentUserRepository,
    @Inject(PAYMENT_CREDIT_REPOSITORY)
    private readonly creditRepository: IPaymentCreditRepository,
    @Inject(PAYMENT_CREDIT_TRANSACTION_REPOSITORY)
    private readonly txRepository: IPaymentCreditTransactionRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * GET /admin/reconciliation
   *
   * 기간 내 결제 기록(Payment) vs 크레딧 잔액(Credit)을 비교하여
   * 불일치 항목과 요약을 반환합니다.
   */
  async getReconciliationReport(query: ReconciliationQueryDto): Promise<ReconciliationReport> {
    // 1. 기간 내 완료된 credit_purchase 결제 조회
    const payments = await this.paymentRepository.getReconciliationPayments({
      startDate: query.startDate,
      endDate: query.endDate,
      userId: query.userId,
    });

    // 2. 유저별 결제 기반 예상 크레딧 합산
    const expectedByUser = new Map<string, { total: number; lastPaymentAt: Date | null }>();
    let totalCreditGranted = 0;

    for (const p of payments) {
      const granted: number =
        typeof p.metadata?.creditsPurchased === 'number' ? p.metadata.creditsPurchased : 0;
      totalCreditGranted += granted;

      const prev = expectedByUser.get(p.userId) ?? { total: 0, lastPaymentAt: null };
      expectedByUser.set(p.userId, {
        total: prev.total + granted,
        lastPaymentAt:
          prev.lastPaymentAt === null || p.createdAt > prev.lastPaymentAt
            ? p.createdAt
            : prev.lastPaymentAt,
      });
    }

    // 3. 해당 유저들의 실제 크레딧 잔액 일괄 조회
    const userIds = Array.from(expectedByUser.keys());
    let totalCreditBalance = 0;

    const discrepancies: ReconciliationDiscrepancyItem[] = [];

    if (userIds.length > 0) {
      const [credits, users] = await Promise.all([
        this.creditRepository.findAll({
          where: { userId: In(userIds) },
          select: { userId: true, balance: true },
        }),
        this.userRepository.findAll({
          where: { id: In(userIds) },
          select: { id: true, email: true },
        }),
      ]);

      const creditMap = new Map(credits.map(c => [c.userId, c.balance]));
      const userMap = new Map(users.map(u => [u.id, u.email]));

      totalCreditBalance = credits.reduce((sum, c) => sum + c.balance, 0);

      for (const [userId, { total: expected, lastPaymentAt }] of expectedByUser) {
        const actual = creditMap.get(userId) ?? 0;
        const diff = actual - expected;

        // 불일치 감지: 결제 기반 예상치와 실제 잔액이 다른 경우
        // (실제 잔액이 예상보다 낮으면 크레딧이 미지급된 것)
        if (diff !== 0) {
          discrepancies.push({
            userId,
            email: userMap.get(userId) ?? '',
            expectedCredits: expected,
            actualCredits: actual,
            diff,
            lastPaymentAt,
          });

          this.logger.warn(
            `Reconciliation discrepancy: userId=${userId} expected=${expected} actual=${actual} diff=${diff}`,
          );
        }
      }
    }

    return {
      summary: {
        totalPayments: payments.length,
        totalCreditGranted,
        totalCreditBalance,
        discrepancyCount: discrepancies.length,
      },
      discrepancies,
    };
  }

  /**
   * GET /admin/reconciliation/user/:userId
   *
   * 특정 유저의 결제 이력, 크레딧 트랜잭션, 현재 잔액을 모두 반환합니다.
   */
  async getUserReconciliationDetail(userId: string): Promise<UserReconciliationDetail> {
    const [user, credit, payments, transactions] = await Promise.all([
      this.userRepository.findOne({
        where: { id: userId },
        select: { id: true, email: true },
      }),
      this.creditRepository.findOne({
        where: { userId },
        select: { balance: true },
      }),
      this.paymentRepository.findAll({
        where: { userId, status: PaymentStatus.COMPLETED, type: PaymentType.CREDIT_PURCHASE },
        order: { createdAt: 'DESC' as const },
        select: { id: true, amount: true, metadata: true, status: true, createdAt: true },
      }),
      this.txRepository.findAll({
        where: { userId },
        order: { createdAt: 'DESC' as const },
        select: { id: true, type: true, amount: true, balanceAfter: true, reason: true, createdAt: true },
      }),
    ]);

    if (!user) {
      throw new NotFoundException(`User not found: ${userId}`);
    }

    const currentBalance = credit?.balance ?? 0;

    // 트랜잭션 합산으로 예상 잔액 계산
    const expectedBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);

    return {
      userId,
      email: user.email,
      currentBalance,
      payments: payments.map(p => ({
        id: p.id,
        amount: p.amount,
        creditsGranted:
          typeof p.metadata?.creditsPurchased === 'number' ? p.metadata.creditsPurchased : 0,
        status: p.status,
        createdAt: p.createdAt,
      })),
      creditTransactions: transactions.map(tx => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount,
        balanceAfter: tx.balanceAfter,
        reason: tx.reason,
        createdAt: tx.createdAt,
      })),
      expectedBalance,
    };
  }

  /**
   * POST /admin/reconciliation/adjust
   *
   * 관리자 수동 크레딧 조정.
   * amount > 0 : 추가, amount < 0 : 차감
   * TypeORM save() null-FK 문제를 피하기 위해 update() 사용.
   */
  async adjustCredit(dto: AdjustCreditDto): Promise<AdjustCreditResult> {
    if (dto.amount === 0) {
      throw new BadRequestException('amount는 0이 될 수 없습니다');
    }

    return this.dataSource.transaction(async manager => {
      // 유저 및 크레딧 잔액 확인 (비관적 잠금)
      const credit = await manager
        .getRepository(Credit)
        .createQueryBuilder('c')
        .setLock('pessimistic_write')
        .where('c.userId = :userId', { userId: dto.userId })
        .getOne();

      if (!credit) {
        throw new NotFoundException(`Credit record not found for user: ${dto.userId}`);
      }

      const previousBalance = credit.balance;
      const newBalance = previousBalance + dto.amount;

      if (newBalance < 0) {
        throw new BadRequestException(
          `차감 후 잔액(${newBalance})이 음수가 됩니다. 현재 잔액: ${previousBalance}`,
        );
      }

      // save() 대신 update() 사용 — nullable FK null 무시 문제 방지
      await manager.getRepository(Credit).update({ userId: dto.userId }, { balance: newBalance });

      // 감사 로그용 트랜잭션 기록
      const txType =
        dto.amount > 0 ? CreditTransactionType.ADDITION : CreditTransactionType.DEDUCTION;

      const tx = manager.getRepository(CreditTransaction).create({
        userId: dto.userId,
        type: txType,
        amount: dto.amount,
        balanceAfter: newBalance,
        reason: `[Admin Adjustment] ${dto.reason}`,
        metadata: {
          source: 'admin_reconciliation',
          adjustedBy: 'admin',
        },
        referenceId: null,
        referenceType: 'admin_adjustment',
      });
      const savedTx = await manager.getRepository(CreditTransaction).save(tx);

      this.logger.log(
        `Admin credit adjustment: userId=${dto.userId} amount=${dto.amount} ` +
          `prev=${previousBalance} new=${newBalance} reason="${dto.reason}"`,
      );

      return {
        userId: dto.userId,
        previousBalance,
        newBalance,
        adjustment: dto.amount,
        reason: dto.reason,
        transactionId: savedTx.id,
      };
    });
  }
}
