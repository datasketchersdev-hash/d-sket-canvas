import { Canvas } from '../../../entities/canvas.entity';
import { IBaseRepository } from '../../../common/database';

export interface IMeetingCanvasRepository extends IBaseRepository<Canvas> {
  /** Fetch only id, nodes, edges for diagram snapshot capture. */
  findCanvasNodes(canvasId: string): Promise<Pick<Canvas, 'id' | 'nodes' | 'edges'> | null>;
}
