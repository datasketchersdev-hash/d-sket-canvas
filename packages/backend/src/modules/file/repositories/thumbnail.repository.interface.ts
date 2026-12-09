import { Thumbnail } from '../../../entities/thumbnail.entity';
import { IBaseRepository } from '../../../common/database';
import { DeepPartial } from 'typeorm';

export interface IThumbnailRepository extends IBaseRepository<Thumbnail> {
  /**
   * Persist an already-fetched entity.
   */
  save(entity: Thumbnail): Promise<Thumbnail>;

  /**
   * Build an in-memory entity without persisting.
   */
  build(data: DeepPartial<Thumbnail>): Thumbnail;
}
