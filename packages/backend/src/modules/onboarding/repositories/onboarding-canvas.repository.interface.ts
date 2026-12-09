import { Canvas } from '../../../entities/canvas.entity';
import { IBaseRepository } from '../../../common/database';
import { DeepPartial } from 'typeorm';

export interface IOnboardingCanvasRepository extends IBaseRepository<Canvas> {
  /**
   * Persist an already-fetched or in-memory entity.
   */
  save(entity: Canvas): Promise<Canvas>;

  /**
   * Build an in-memory entity without persisting.
   */
  build(data: DeepPartial<Canvas>): Canvas;
}
