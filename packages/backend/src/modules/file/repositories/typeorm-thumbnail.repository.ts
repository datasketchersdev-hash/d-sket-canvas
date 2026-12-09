import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';
import { Thumbnail } from '../../../entities/thumbnail.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IThumbnailRepository } from './thumbnail.repository.interface';

@Injectable()
export class TypeOrmThumbnailRepository
  extends TypeOrmBaseRepository<Thumbnail>
  implements IThumbnailRepository
{
  constructor(
    @InjectRepository(Thumbnail)
    repo: Repository<Thumbnail>,
  ) {
    super(repo);
  }

  save(entity: Thumbnail): Promise<Thumbnail> {
    return this.repo.save(entity);
  }

  build(data: DeepPartial<Thumbnail>): Thumbnail {
    return this.repo.create(data);
  }
}
