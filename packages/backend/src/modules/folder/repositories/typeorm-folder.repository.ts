import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Folder } from '../../../entities';
import { TypeOrmBaseRepository } from '../../../common/database';
import {
  IFolderRepository,
  FolderQueryOptions,
  FolderSearchOptions,
} from './folder.repository.interface';

@Injectable()
export class TypeOrmFolderRepository
  extends TypeOrmBaseRepository<Folder>
  implements IFolderRepository
{
  constructor(
    @InjectRepository(Folder)
    repo: Repository<Folder>,
  ) {
    super(repo);
  }

  async findByWorkspaceOrdered(workspaceId: string, includeArchived: boolean): Promise<Folder[]> {
    const qb = this.repo
      .createQueryBuilder('folder')
      .where('folder.workspaceId = :workspaceId', { workspaceId })
      .orderBy('folder.sortOrder', 'ASC');

    if (!includeArchived) {
      qb.andWhere('folder.isArchived = false');
    }

    return qb.getMany();
  }

  async findChildrenByParent(parentId: string, options: FolderQueryOptions): Promise<Folder[]> {
    const qb = this.repo
      .createQueryBuilder('folder')
      .where('folder.parentId = :parentId', { parentId })
      .orderBy(`folder.${options.sortBy ?? 'sortOrder'}`, options.sortOrder ?? 'ASC');

    if (!options.includeArchived) {
      qb.andWhere('folder.isArchived = false');
    }

    return qb.getMany();
  }

  async findRootFoldersByWorkspace(
    workspaceId: string,
    options: FolderQueryOptions,
  ): Promise<Folder[]> {
    const qb = this.repo
      .createQueryBuilder('folder')
      .where('folder.workspaceId = :workspaceId', { workspaceId })
      .andWhere('folder.parentId IS NULL')
      .orderBy(`folder.${options.sortBy ?? 'sortOrder'}`, options.sortOrder ?? 'ASC');

    if (!options.includeArchived) {
      qb.andWhere('folder.isArchived = false');
    }

    return qb.getMany();
  }

  async findByPathPattern(pattern: string): Promise<Folder[]> {
    return this.repo
      .createQueryBuilder('folder')
      .where('folder.path LIKE :pattern', { pattern })
      .orderBy('folder.path', 'ASC')
      .getMany();
  }

  async findMaxSortOrder(workspaceId: string, parentId: string | null): Promise<number> {
    const result = await this.repo
      .createQueryBuilder('folder')
      .select('MAX(folder.sortOrder)', 'max')
      .where('folder.workspaceId = :workspaceId', { workspaceId })
      .andWhere(parentId ? 'folder.parentId = :parentId' : 'folder.parentId IS NULL', { parentId })
      .getRawOne<{ max: number | null }>();

    return result?.max ?? -1;
  }

  async updateDescendantPaths(oldPath: string, newPath: string): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ path: () => `REPLACE(path, :oldPath, :newPath)` })
      .where('path LIKE :pattern', { pattern: `${oldPath}%`, oldPath, newPath })
      .execute();
  }

  async updateChildrenOnDelete(
    folderId: string,
    newParentId: string | null,
    newPath: string,
  ): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ parentId: newParentId, path: newPath })
      .where('parentId = :folderId', { folderId })
      .execute();
  }

  async searchFolders(
    workspaceId: string,
    options: FolderSearchOptions,
  ): Promise<[Folder[], number]> {
    const qb = this.repo
      .createQueryBuilder('folder')
      .where('folder.workspaceId = :workspaceId', { workspaceId });

    if (options.q) {
      qb.andWhere('folder.name ILIKE :search', { search: `%${options.q}%` });
    }

    if (!options.includeArchived) {
      qb.andWhere('folder.isArchived = false');
    }

    qb.orderBy(`folder.${options.sortBy ?? 'name'}`, options.sortOrder ?? 'ASC')
      .skip(options.skip)
      .take(options.limit);

    return qb.getManyAndCount();
  }

  async findWithWorkspaceId(folderId: string): Promise<Pick<Folder, 'id' | 'workspaceId'> | null> {
    const result = await this.repo
      .createQueryBuilder('folder')
      .select(['folder.id', 'folder.workspaceId'])
      .where('folder.id = :id', { id: folderId })
      .getOne();
    return result ?? null;
  }

  async isWorkspaceMember(workspaceId: string, userId: string): Promise<boolean> {
    const result = await this.repo.manager
      .createQueryBuilder()
      .select('1')
      .from('workspace_members', 'wm')
      .where('wm."workspaceId" = :workspaceId', { workspaceId })
      .andWhere('wm."userId" = :userId', { userId })
      .getRawOne();
    return result != null;
  }
}
