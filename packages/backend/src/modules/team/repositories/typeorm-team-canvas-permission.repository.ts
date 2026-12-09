import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CanvasPermission } from '../../../entities/canvas-permission.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { ITeamCanvasPermissionRepository } from './team-canvas-permission.repository.interface';

@Injectable()
export class TypeOrmTeamCanvasPermissionRepository
  extends TypeOrmBaseRepository<CanvasPermission>
  implements ITeamCanvasPermissionRepository
{
  constructor(
    @InjectRepository(CanvasPermission)
    repo: Repository<CanvasPermission>,
  ) {
    super(repo);
  }

  async findCanvasIdsByTeam(teamId: string): Promise<{ canvasId: string }[]> {
    return this.repo.find({
      where: { teamId },
      select: { canvasId: true },
    }) as unknown as { canvasId: string }[];
  }

  async deleteUserPermissionsOnCanvases(userId: string, canvasIds: string[]): Promise<void> {
    if (canvasIds.length === 0) return;
    await this.repo.delete({ userId, canvasId: In(canvasIds) });
  }
}
