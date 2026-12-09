import { Canvas, CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
import { IBaseRepository } from '../../../common/database';

export interface IImportCanvasRepository extends IBaseRepository<Canvas> {
  /**
   * Atomic optimistic-lock update of canvas nodes/edges.
   * Returns number of affected rows (0 = version conflict).
   */
  atomicUpdate(
    id: string,
    nodes: CanvasNode[],
    edges: CanvasEdge[],
    newVersion: number,
    expectedVersion: number,
  ): Promise<number>;
}
