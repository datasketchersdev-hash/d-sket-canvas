import { File } from '../../../entities/file.entity';
import { IBaseRepository } from '../../../common/database';
import { DeepPartial } from 'typeorm';

export interface IFileRepository extends IBaseRepository<File> {
  /**
   * Persist an already-fetched or in-memory entity (used for PENDING → COMPLETED transitions).
   */
  save(entity: File): Promise<File>;

  /**
   * Build an in-memory entity without persisting (for staged writes).
   */
  build(data: DeepPartial<File>): File;
}
