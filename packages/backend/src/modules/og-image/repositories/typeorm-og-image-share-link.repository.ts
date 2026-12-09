import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ShareLink } from '../../../entities/share-link.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IOgImageShareLinkRepository } from './og-image-share-link.repository.interface';

@Injectable()
export class TypeOrmOgImageShareLinkRepository
  extends TypeOrmBaseRepository<ShareLink>
  implements IOgImageShareLinkRepository
{
  constructor(
    @InjectRepository(ShareLink)
    repo: Repository<ShareLink>,
  ) {
    super(repo);
  }
}
