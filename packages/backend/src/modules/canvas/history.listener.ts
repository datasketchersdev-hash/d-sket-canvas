/**
 * CanvasOperationHistoryListener — WebSocket op → canvas_history sync (#1164)
 *
 * Listens for 'operation.applied' events emitted by SyncService and creates
 * a canvas_history entry so that every WebSocket operation is visible in the
 * history timeline.
 *
 * Design:
 *   - Event is emitted fire-and-forget from SyncService — this listener must
 *     NEVER throw: all errors are swallowed after logging.
 *   - changeType = AUTO_SAVE (mirrors how undo/redo records history)
 *   - source = 'collaboration' (WebSocket path)
 *
 * Event payload: OperationAppliedEvent (see below)
 */

import { Injectable, Logger, Inject } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ICanvasRepository,
  CANVAS_REPOSITORY,
  ICanvasHistoryRepository,
  CANVAS_HISTORY_REPOSITORY,
} from './repositories';
import { CanvasChangeType } from '../../entities/canvas-history.entity';

/** Payload emitted by SyncService after a successful operation (#1164) */
export interface OperationAppliedEvent {
  canvasId: string;
  userId: string;
  operationId: string;
  operationType: string;
  version: number;
}

@Injectable()
export class CanvasOperationHistoryListener {
  private readonly logger = new Logger(CanvasOperationHistoryListener.name);

  constructor(
    @Inject(CANVAS_REPOSITORY)
    private readonly canvasRepository: ICanvasRepository,
    @Inject(CANVAS_HISTORY_REPOSITORY)
    private readonly historyRepository: ICanvasHistoryRepository,
  ) {}

  /**
   * Create a canvas_history snapshot entry whenever a WebSocket operation
   * is successfully applied to the canvas.
   *
   * Non-fatal: errors are logged but never propagated to the caller.
   * The canvas is re-loaded here (not passed in the event) so the snapshot
   * always reflects the post-operation state that was already saved to DB.
   */
  @OnEvent('operation.applied')
  async handleOperationApplied(event: OperationAppliedEvent): Promise<void> {
    const { canvasId, userId, operationType, version } = event;

    try {
      const canvas = await this.canvasRepository.findOneBy({ id: canvasId });
      if (!canvas) {
        // Canvas deleted between operation application and this listener — skip
        this.logger.warn(
          `[#1164] canvas ${canvasId} not found for history entry (op ${operationType} v${version})`,
        );
        return;
      }

      await this.historyRepository.create({
        canvasId,
        version,
        snapshot: {
          name: canvas.name,
          description: canvas.description,
          nodes: canvas.nodes,
          edges: canvas.edges,
          viewport: canvas.viewport,
          settings: canvas.settings,
        },
        changeType: CanvasChangeType.AUTO_SAVE,
        changedBy: userId,
        changeMetadata: {
          summary: `${operationType} operation`,
          source: 'collaboration',
        },
      });

      this.logger.debug(
        `[#1164] history entry created: canvas=${canvasId} v=${version} op=${operationType}`,
      );
    } catch (err) {
      // Must not throw — SyncService emits fire-and-forget
      this.logger.error(
        `[#1164] failed to create history entry for canvas=${canvasId} v=${version}: ` +
          `${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
