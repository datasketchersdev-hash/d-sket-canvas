import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Workspace } from '../../../entities';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IWorkspaceRepository, WorkspaceQueryOptions } from './workspace.repository.interface';

@Injectable()
export class TypeOrmWorkspaceRepository
  extends TypeOrmBaseRepository<Workspace>
  implements IWorkspaceRepository
{
  constructor(
    @InjectRepository(Workspace)
    repo: Repository<Workspace>,
  ) {
    super(repo);
  }

  async findUserWorkspacesWithCount(
    options: WorkspaceQueryOptions,
  ): Promise<[Workspace[], number]> {
    const { userId, page, limit, sortBy = 'createdAt', sortOrder = 'desc', search } = options;
    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('workspace')
      .leftJoin('workspace.members', 'member')
      .where('(workspace.ownerId = :userId OR member.userId = :userId)', { userId })
      .andWhere('workspace.deletedAt IS NULL');

    if (search) {
      qb.andWhere(
        '(workspace.name ILIKE :search OR workspace.description ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    qb.orderBy(
      `workspace.${sortBy}`,
      sortOrder.toUpperCase() as 'ASC' | 'DESC',
    )
      .skip(skip)
      .take(limit);

    return qb.getManyAndCount();
  }
}
