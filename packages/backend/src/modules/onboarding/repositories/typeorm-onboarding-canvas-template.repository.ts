import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CanvasTemplate } from '../../../entities/canvas-template.entity';
import { TypeOrmBaseRepository } from '../../../common/database';
import { IOnboardingCanvasTemplateRepository } from './onboarding-canvas-template.repository.interface';

@Injectable()
export class TypeOrmOnboardingCanvasTemplateRepository
  extends TypeOrmBaseRepository<CanvasTemplate>
  implements IOnboardingCanvasTemplateRepository
{
  constructor(
    @InjectRepository(CanvasTemplate)
    repo: Repository<CanvasTemplate>,
  ) {
    super(repo);
  }

  async findRecommended(limit: number): Promise<CanvasTemplate[]> {
    return this.repo
      .createQueryBuilder('t')
      .where('t.deletedAt IS NULL')
      .andWhere('(t.isOfficial = true OR t.isPublic = true)')
      .orderBy('t.isOfficial', 'DESC')
      .addOrderBy('t.usageCount', 'DESC')
      .limit(limit)
      .getMany();
  }
}
