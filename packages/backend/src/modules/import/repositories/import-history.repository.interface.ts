import { ImportHistory } from '../../../entities/import-history.entity';
import { IBaseRepository } from '../../../common/database';

export interface IImportHistoryRepository extends IBaseRepository<ImportHistory> {
  /**
   * Persist an already-fetched entity.
   */
  save(entity: ImportHistory): Promise<ImportHistory>;
}
