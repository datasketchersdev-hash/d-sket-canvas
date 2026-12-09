import { CanvasTemplate } from '../../../entities/canvas-template.entity';
import { IBaseRepository } from '../../../common/database';
import { TemplateQueryDto } from '../dto';

export interface TemplateCategoryCount {
  name: string;
  count: string;
}

export interface ITemplateCanvasTemplateRepository extends IBaseRepository<CanvasTemplate> {
  /**
   * Persist an already-fetched entity (used when entity has relations loaded).
   */
  save(entity: CanvasTemplate): Promise<CanvasTemplate>;

  /**
   * Filter and paginate templates with complex visibility rules.
   */
  findWithFilters(query: TemplateQueryDto, userId: string): Promise<[CanvasTemplate[], number]>;

  /**
   * Group templates by category with counts (for category list).
   */
  getCategoryCounts(userId: string): Promise<TemplateCategoryCount[]>;

  /**
   * Increment usageCount atomically.
   */
  incrementUsage(id: string): Promise<void>;
}
