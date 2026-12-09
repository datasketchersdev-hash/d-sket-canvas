import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Referral } from '../../../entities/referral.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IReferralRepository } from './referral.repository.interface';

@Injectable()
export class TypeOrmReferralRepository
  extends TypeOrmBaseRepository<Referral>
  implements IReferralRepository
{
  constructor(
    @InjectRepository(Referral)
    repo: Repository<Referral>,
  ) {
    super(repo);
  }
}
