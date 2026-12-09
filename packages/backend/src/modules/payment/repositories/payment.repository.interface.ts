import { DeepPartial } from 'typeorm';
import { Payment, PaymentStatus } from '../../../entities/payment.entity';
import { IBaseRepository } from '../../../common/database';

export interface PaymentBillingSummary {
  paymentCount: string;
  totalSpent: string;
  thisMonthSpent: string;
}

export interface IPaymentRepository extends IBaseRepository<Payment> {
  /** In-memory entity creation without saving (used with save()). */
  build(data: DeepPartial<Payment>): Payment;

  /** Persist an already-created or mutated entity. */
  save(entity: Payment): Promise<Payment>;

  /**
   * Aggregate query for billing summary: count, totalSpent, thisMonthSpent.
   * Only counts COMPLETED payments for the user.
   */
  getBillingSummaryAggregates(userId: string, startOfMonth: Date): Promise<PaymentBillingSummary>;

  /**
   * Paginated reconciliation payments QB (complex filter by status/type/date range + optional userId).
   * Returns flat payment objects with select: id, userId, metadata, createdAt.
   */
  getReconciliationPayments(query: {
    startDate: string;
    endDate: string;
    userId?: string | undefined;
  }): Promise<Array<Pick<Payment, 'id' | 'userId' | 'metadata' | 'createdAt'>>>;
}
