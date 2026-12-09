import { Credit } from '../../../entities/credit.entity';
import { IBaseRepository } from '../../../common/database';

export interface IPaymentCreditRepository extends IBaseRepository<Credit> {}
