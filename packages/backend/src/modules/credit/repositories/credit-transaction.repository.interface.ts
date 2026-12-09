import { CreditTransaction } from '../../../entities/credit-transaction.entity';
import { IBaseRepository } from '../../../common/database';

export interface CreditUsageTotals {
  totalCreditsUsed: string;
  totalGenerations: string;
}

export interface CreditByDiagramType {
  diagramType: string;
  count: string;
  creditsUsed: string;
}

export interface CreditDailyUsage {
  date: string | Date;
  creditsUsed: string;
  generationCount: string;
}

export interface ICreditTransactionRepository extends IBaseRepository<CreditTransaction> {
  findTransactionHistory(params: {
    userId: string;
    type?: string | undefined;
    startDate?: Date | undefined;
    endDate?: Date | undefined;
    sortOrder: 'ASC' | 'DESC';
    offset: number;
    limit: number;
  }): Promise<[CreditTransaction[], number]>;

  getUsageTotals(params: {
    userId: string;
    type: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<CreditUsageTotals | undefined>;

  getUsageByDiagramType(params: {
    userId: string;
    type: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<CreditByDiagramType[]>;

  getDailyUsage(params: {
    userId: string;
    type: string;
    periodStart: Date;
    periodEnd: Date;
  }): Promise<CreditDailyUsage[]>;
}
