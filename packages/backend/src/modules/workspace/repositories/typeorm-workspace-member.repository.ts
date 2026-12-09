import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WorkspaceMember } from '../../../entities';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IWorkspaceMemberRepository } from './workspace-member.repository.interface';

@Injectable()
export class TypeOrmWorkspaceMemberRepository
  extends TypeOrmBaseRepository<WorkspaceMember>
  implements IWorkspaceMemberRepository
{
  constructor(
    @InjectRepository(WorkspaceMember)
    repo: Repository<WorkspaceMember>,
  ) {
    super(repo);
  }

  async findMemberCountsByWorkspaces(
    workspaceIds: string[],
  ): Promise<{ workspaceId: string; count: string }[]> {
    return this.repo
      .createQueryBuilder('member')
      .select('member.workspaceId', 'workspaceId')
      .addSelect('COUNT(member.id)', 'count')
      .where('member.workspaceId IN (:...workspaceIds)', { workspaceIds })
      .groupBy('member.workspaceId')
      .getRawMany<{ workspaceId: string; count: string }>();
  }

  async findMembersWithUser(workspaceId: string): Promise<WorkspaceMember[]> {
    return this.repo.find({
      where: { workspaceId },
      relations: ['user'],
      order: { joinedAt: 'ASC' },
    });
  }
}
