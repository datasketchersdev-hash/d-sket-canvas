import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CanvasTemplate } from '../../../entities/canvas-template.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import {
  ITemplateCanvasTemplateRepository,
  TemplateCategoryCount,
} from './template-canvas-template.repository.interface';
import { TemplateQueryDto } from '../dto';

@Injectable()
export class TypeOrmTemplateCanvasTemplateRepository
  extends TypeOrmBaseRepository<CanvasTemplate>
  implements ITemplateCanvasTemplateRepository
{
  constructor(
    @InjectRepository(CanvasTemplate)
    repo: Repository<CanvasTemplate>,
  ) {
    super(repo);
  }

  save(entity: CanvasTemplate): Promise<CanvasTemplate> {
    return this.repo.save(entity);
  }

  async findWithFilters(
    query: TemplateQueryDto,
    userId: string,
  ): Promise<[CanvasTemplate[], number]> {
    const {
      page = 1,
      limit = 20,
      category,
      search,
      isPublic,
      isOfficial,
      workspaceId,
      createdBy,
      tags,
      sortBy = 'createdAt',
      sortOrder = 'DESC',
    } = query;

    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('template')
      .leftJoinAndSelect('template.creator', 'creator')
      .where('template.deletedAt IS NULL');

    qb.andWhere(
      '(template.createdBy = :userId OR template.isPublic = true' +
        (workspaceId ? ' OR template.workspaceId = :workspaceId' : '') +
        ')',
      { userId, workspaceId },
    );

    if (category) {
      qb.andWhere('template.category = :category', { category });
    }
    if (search) {
      qb.andWhere('(template.name ILIKE :search OR template.description ILIKE :search)', {
        search: `%${search}%`,
      });
    }
    if (isPublic !== undefined) {
      qb.andWhere('template.isPublic = :isPublic', { isPublic });
    }
    if (isOfficial !== undefined) {
      qb.andWhere('template.isOfficial = :isOfficial', { isOfficial });
    }
    if (createdBy) {
      qb.andWhere('template.createdBy = :createdBy', { createdBy });
    }
    if (tags) {
      const tagArray = tags.split(',').map((t: string) => t.trim());
      qb.andWhere('template.tags && :tags', { tags: tagArray });
    }

    qb.orderBy(`template.${sortBy}`, sortOrder as 'ASC' | 'DESC');
    qb.skip(skip).take(limit);

    return qb.getManyAndCount();
  }

  async getCategoryCounts(userId: string): Promise<TemplateCategoryCount[]> {
    return this.repo
      .createQueryBuilder('template')
      .select('template.category', 'name')
      .addSelect('COUNT(*)', 'count')
      .where('template.deletedAt IS NULL')
      .andWhere('(template.createdBy = :userId OR template.isPublic = true)', { userId })
      .groupBy('template.category')
      .orderBy('count', 'DESC')
      .getRawMany<TemplateCategoryCount>();
  }

  async incrementUsage(id: string): Promise<void> {
    await this.repo.increment({ id }, 'usageCount', 1);
  }
}
