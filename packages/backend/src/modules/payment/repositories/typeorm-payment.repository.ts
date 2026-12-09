import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { Payment, PaymentStatus, PaymentType } from '../../../entities/payment.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IPaymentRepository, PaymentBillingSummary } from './payment.repository.interface';

@Injectable()
export class TypeOrmPaymentRepository
  extends TypeOrmBaseRepository<Payment>
  implements IPaymentRepository
{
  constructor(
    @InjectRepository(Payment)
    repo: Repository<Payment>,
  ) {
    super(repo);
  }

  build(data: DeepPartial<Payment>): Payment {
    return this.repo.create(data);
  }

  async save(entity: Payment): Promise<Payment> {
    return this.repo.save(entity);
  }

  async getBillingSummaryAggregates(
    userId: string,
    startOfMonth: Date,
  ): Promise<PaymentBillingSummary> {
    const result = await this.repo
      .createQueryBuilder('p')
      .select('COUNT(p.id)', 'paymentCount')
      .addSelect('COALESCE(SUM(p.amount - p.refundedAmount), 0)', 'totalSpent')
      .addSelect(
        `COALESCE(SUM(CASE WHEN p.createdAt >= :startOfMonth THEN p.amount - p.refundedAmount ELSE 0 END), 0)`,
        'thisMonthSpent',
      )
      .where('p.userId = :userId', { userId })
      .andWhere('p.status = :status', { status: PaymentStatus.COMPLETED })
      .setParameter('startOfMonth', startOfMonth)
      .getRawOne<PaymentBillingSummary>();

    return result ?? { paymentCount: '0', totalSpent: '0', thisMonthSpent: '0' };
  }

  async getReconciliationPayments(query: {
    startDate: string;
    endDate: string;
    userId?: string | undefined;
  }): Promise<Array<Pick<Payment, 'id' | 'userId' | 'metadata' | 'createdAt'>>> {
    const start = new Date(query.startDate);
    const end = new Date(query.endDate);

    const qb = this.repo
      .createQueryBuilder('p')
      .where('p.status = :status', { status: PaymentStatus.COMPLETED })
      .andWhere('p.type = :type', { type: PaymentType.CREDIT_PURCHASE })
      .andWhere('p.createdAt >= :start', { start })
      .andWhere('p.createdAt <= :end', { end })
      .select(['p.id', 'p.userId', 'p.metadata', 'p.createdAt']);

    if (query.userId) {
      qb.andWhere('p.userId = :userId', { userId: query.userId });
    }

    return qb.getMany();
  }
}
