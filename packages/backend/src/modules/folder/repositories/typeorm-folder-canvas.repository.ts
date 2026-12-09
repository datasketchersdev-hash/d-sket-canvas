import { Injectable } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IFolderCanvasRepository } from './folder-canvas.repository.interface';

@Injectable()
export class TypeOrmFolderCanvasRepository
  extends TypeOrmBaseRepository<Canvas>
  implements IFolderCanvasRepository
{
  constructor(repo: Repository<Canvas>) {
    super(repo);
  }

  async findRootCanvasesByWorkspace(workspaceId: string): Promise<Canvas[]> {
    return this.repo
      .createQueryBuilder('canvas')
      .leftJoinAndSelect('canvas.owner', 'owner')
      .where('canvas.folderId IS NULL')
      .andWhere('canvas.status = :status', { status: CanvasStatus.ACTIVE })
      .andWhere(
        'canvas.ownerId IN (SELECT wm."userId" FROM workspace_members wm WHERE wm."workspaceId" = :workspaceId)',
        { workspaceId },
      )
      .orderBy('canvas.updatedAt', 'DESC')
      .getMany();
  }

  async updateFolderIdByFolder(folderId: string, newFolderId: string | null): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ folderId: newFolderId })
      .where('folderId = :folderId', { folderId })
      .execute();
  }

  async markDeletedByFolders(folderIds: string[]): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ status: CanvasStatus.DELETED })
      .where('folderId IN (:...folderIds)', { folderIds })
      .execute();
  }
}
