import { CreditTransaction } from '../../../entities/credit-transaction.entity';
import { IBaseRepository } from '../../../common/database';

export interface IPaymentCreditTransactionRepository extends IBaseRepository<CreditTransaction> {}
