import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ImportHistory } from '../../../entities/import-history.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IImportHistoryRepository } from './import-history.repository.interface';

@Injectable()
export class TypeOrmImportHistoryRepository
  extends TypeOrmBaseRepository<ImportHistory>
  implements IImportHistoryRepository
{
  constructor(
    @InjectRepository(ImportHistory)
    repo: Repository<ImportHistory>,
  ) {
    super(repo);
  }

  save(entity: ImportHistory): Promise<ImportHistory> {
    return this.repo.save(entity);
  }
}
