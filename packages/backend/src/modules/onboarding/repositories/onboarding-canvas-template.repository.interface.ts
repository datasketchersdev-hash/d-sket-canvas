import { CanvasTemplate } from '../../../entities/canvas-template.entity';
import { IBaseRepository } from '../../../common/database';

export interface IOnboardingCanvasTemplateRepository extends IBaseRepository<CanvasTemplate> {
  /**
   * Fetch recommended templates (official or public), ordered by official first then usage.
   */
  findRecommended(limit: number): Promise<CanvasTemplate[]>;
}
