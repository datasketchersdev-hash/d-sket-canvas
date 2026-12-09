import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { GoneException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { ShareLink } from '../../../entities';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IShareLinkRepository } from './share-link.repository.interface';

@Injectable()
export class TypeOrmShareLinkRepository
  extends TypeOrmBaseRepository<ShareLink>
  implements IShareLinkRepository
{
  constructor(
    @InjectRepository(ShareLink)
    repo: Repository<ShareLink>,
  ) {
    super(repo);
  }

  async atomicIncrementUseCount(linkId: string, maxUses: number | null): Promise<void> {
    const qb = this.repo
      .createQueryBuilder()
      .update(ShareLink)
      .set({ useCount: () => '"useCount" + 1' })
      .where('id = :id', { id: linkId });

    if (maxUses !== null) {
      qb.andWhere('"useCount" < :maxUses', { maxUses });
    }

    const result = await qb.execute();

    if (result.affected === 0 && maxUses !== null) {
      // #475: GoneException (410) — resource exhausted, not missing
      throw new GoneException('Share link has reached its maximum number of uses');
    }
  }
}
