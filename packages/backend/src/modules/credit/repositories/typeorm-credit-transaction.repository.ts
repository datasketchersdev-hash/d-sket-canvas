import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreditTransaction } from '../../../entities/credit-transaction.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import {
  ICreditTransactionRepository,
  CreditUsageTotals,
  CreditByDiagramType,
  CreditDailyUsage,
} from './credit-transaction.repository.interface';

@Injectable()
export class TypeOrmCreditTransactionRepository
  extends TypeOrmBaseRepository<CreditTransaction>
  implements ICreditTransactionRepository
{
  constructor(
    @InjectRepository(CreditTransaction)
    repo: Repository<CreditTransaction>,
  ) {
    super(repo);
  }

  async findTransactionHistory(params: {
    userId: string;
    type?: string | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    sortOrder: 'ASC' | 'DESC';
    offset: number;
    limit: number;
  }): Promise<[CreditTransaction[], number]> {
    const qb = this.repo
      .createQueryBuilder('tx')
      .where('tx.userId = :userId', { userId: params.userId });

    if (params.type) {
      qb.andWhere('tx.type = :type', { type: params.type });
    }
    if (params.startDate) {
      qb.andWhere('tx.createdAt >= :startDate', { startDate: params.startDate });
    }
    if (params.endDate) {
      qb.andWhere('tx.createdAt <= :endDate', { endDate: params.endDate });
    }

    qb.orderBy('tx.createdAt', params.sortOrder);

    return qb.skip(params.offset).take(params.limit).getManyAndCount();
  }

  async getUsageTotals(params: {
    userId: string;
    type: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<CreditUsageTotals | undefined> {
    return this.repo
      .createQueryBuilder('tx')
      .select('COALESCE(SUM(ABS(tx.amount)), 0)', 'totalCreditsUsed')
      .addSelect('COUNT(*)', 'totalGenerations')
      .where('tx.userId = :userId', { userId: params.userId })
      .andWhere('tx.type = :type', { type: params.type })
      .andWhere('tx.createdAt >= :start', { start: params.periodStart })
      .andWhere('tx.createdAt <= :end', { end: params.periodEnd })
      .getRawOne<CreditUsageTotals>();
  }

  async getUsageByDiagramType(params: {
    userId: string;
    type: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<CreditByDiagramType[]> {
    return this.repo
      .createQueryBuilder('tx')
      .select("COALESCE(tx.metadata->>'diagramType', 'unknown')", 'diagramType')
      .addSelect('COUNT(*)', 'count')
      .addSelect('SUM(ABS(tx.amount))', 'creditsUsed')
      .where('tx.userId = :userId', { userId: params.userId })
      .andWhere('tx.type = :type', { type: params.type })
      .andWhere('tx.createdAt >= :start', { start: params.periodStart })
      .andWhere('tx.createdAt <= :end', { end: params.periodEnd })
      .groupBy("COALESCE(tx.metadata->>'diagramType', 'unknown')")
      .getRawMany<CreditByDiagramType>();
  }

  async getDailyUsage(params: {
    userId: string;
    type: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<CreditDailyUsage[]> {
    return this.repo
      .createQueryBuilder('tx')
      .select('DATE(tx.createdAt)', 'date')
      .addSelect('SUM(ABS(tx.amount))', 'creditsUsed')
      .addSelect('COUNT(*)', 'generationCount')
      .where('tx.userId = :userId', { userId: params.userId })
      .andWhere('tx.type = :type', { type: params.type })
      .andWhere('tx.createdAt >= :start', { start: params.periodStart })
      .andWhere('tx.createdAt <= :end', { end: params.periodEnd })
      .groupBy('DATE(tx.createdAt)')
      .orderBy('DATE(tx.createdAt)', 'ASC')
      .getRawMany<CreditDailyUsage>();
  }
}
