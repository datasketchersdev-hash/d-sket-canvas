import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RegressionCorpus } from '../../../entities/regression-corpus.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IDevRegressionCorpusRepository } from './regression-corpus.repository.interface';

@Injectable()
export class TypeOrmDevRegressionCorpusRepository
  extends TypeOrmBaseRepository<RegressionCorpus>
  implements IDevRegressionCorpusRepository
{
  constructor(
    @InjectRepository(RegressionCorpus)
    repo: Repository<RegressionCorpus>,
  ) {
    super(repo);
  }
}
