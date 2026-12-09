import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { File } from '../../../entities/file.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IFileRepository } from './file.repository.interface';

@Injectable()
export class TypeOrmFileRepository
  extends TypeOrmBaseRepository<File>
  implements IFileRepository
{
  constructor(
    @InjectRepository(File)
    repo: Repository<File>,
  ) {
    super(repo);
  }

  save(entity: File): Promise<File> {
    return this.repo.save(entity);
  }

  build(data: DeepPartial<File>): File {
    return this.repo.create(data);
  }
}
