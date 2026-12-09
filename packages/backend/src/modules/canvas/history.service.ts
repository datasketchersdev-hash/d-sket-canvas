/**
 * History Service
 *
 * Business logic for canvas history operations including:
 * - History retrieval with pagination
 * - Version snapshots
 * - Restore to previous versions
 * - Undo/Redo operations
 * - Version diff calculation
 */

import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { In } from 'typeorm';

import { Canvas, CanvasNode, CanvasEdge } from '../../entities/canvas.entity';
import {
  CanvasHistory,
  CanvasChangeType,
  CanvasSnapshot,
} from '../../entities/canvas-history.entity';
import { ITransactionManager, TRANSACTION_MANAGER } from '../../common/database';
import { UndoStackService } from '../../services/undo-stack.service';
import equal from 'fast-deep-equal';
import {
  HistoryQueryDto,
  HistoryListDto,
  HistoryEntryDto,
  CanvasSnapshotDto,
  RestoreResultDto,
  UndoResultDto,
  RedoResultDto,
  DiffResultDto,
} from './dto/history';
import { Operation } from '../../gateways/dto';
import {
  isCanvasNode,
  isCanvasEdge,
  isPositionData,
  isRecord,
} from '../../common/guards/type-guards';
import {
  ICanvasRepository,
  CANVAS_REPOSITORY,
  ICanvasHistoryRepository,
  CANVAS_HISTORY_REPOSITORY,
} from './repositories';

@Injectable()
export class HistoryService {
  private readonly logger = new Logger(HistoryService.name);

  constructor(
    @Inject(CANVAS_REPOSITORY)
    private readonly canvasRepository: ICanvasRepository,
    @Inject(CANVAS_HISTORY_REPOSITORY)
    private readonly historyRepository: ICanvasHistoryRepository,
    private readonly undoStackService: UndoStackService,
    @Inject(TRANSACTION_MANAGER)
    private readonly txManager: ITransactionManager,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  // ============================================================================
  // History Retrieval
  // ============================================================================

  /**
   * Get paginated canvas history
   */
  async getHistory(
    canvasId: string,
    userId: string,
    query: HistoryQueryDto,
  ): Promise<HistoryListDto> {
    this.logger.debug(`Fetching history for canvas ${canvasId}`);

    // Verify access
    await this.verifyCanvasAccess(canvasId, userId);

    const { page = 1, limit = 20, userId: filterUserId, startDate, endDate } = query;
    const skip = (page - 1) * limit;

    const [histories, total] = await this.historyRepository.findHistoryList({
      canvasId,
      filterUserId,
      startDate,
      endDate,
      skip,
      limit,
    });

    // Map to DTOs
    const items: HistoryEntryDto[] = histories.map(history => this.mapToHistoryEntry(history));

    return HistoryListDto.create(items, total, page, limit);
  }

  /**
   * Get canvas snapshot at a specific version
   */
  async getSnapshot(canvasId: string, version: number, userId: string): Promise<CanvasSnapshotDto> {
    this.logger.debug(`Fetching snapshot for canvas ${canvasId} at version ${version}`);

    // Verify access
    await this.verifyCanvasAccess(canvasId, userId);

    // Find the history entry at this version
    const history = await this.historyRepository.findOne({
      where: { canvasId, version },
      relations: ['changedByUser'],
    });

    if (!history) {
      throw new NotFoundException(`No history found for canvas ${canvasId} at version ${version}`);
    }

    return {
      version: history.version,
      name: history.snapshot.name,
      description: history.snapshot.description,
      nodes: history.snapshot.nodes,
      edges: history.snapshot.edges,
      viewport: history.snapshot.viewport,
      settings: history.snapshot.settings,
      createdAt: history.createdAt.toISOString(),
      changedBy: history.changedBy,
      changedByName: history.changedByUser?.name || null,
    };
  }

  // ============================================================================
  // Restore Operations
  // ============================================================================

  /**
   * Restore canvas to a specific version
   */
  async restoreToVersion(
    canvasId: string,
    version: number,
    userId: string,
  ): Promise<RestoreResultDto> {
    this.logger.debug(`Restoring canvas ${canvasId} to version ${version}`);

    // Verify write access (read-only check, outside transaction)
    const canvas = await this.verifyCanvasWriteAccess(canvasId, userId);

    // Get the target snapshot (read-only, outside transaction)
    const targetHistory = await this.historyRepository.findOneBy({ canvasId, version });

    if (!targetHistory) {
      throw new NotFoundException(`No history found for canvas ${canvasId} at version ${version}`);
    }

    // Calculate changes (pure computation, outside transaction)
    const changes = this.calculateChanges(canvas, targetHistory.snapshot);

    // #1006: Wrap canvas update + history creation in a single transaction so
    // a failure in either write leaves no partial state (e.g. canvas updated
    // but no history entry, or history entry without canvas update).
    const newVersion = canvas.version + 1;
    const savedCanvas = await this.txManager.run(async tx => {
      const canvasRepo = tx.getRepository(Canvas);
      const historyRepo = tx.getRepository(CanvasHistory);

      // Apply the restore within the transaction
      const saved = await canvasRepo.update(canvas.id, {
        name: targetHistory.snapshot.name,
        description: targetHistory.snapshot.description,
        nodes: targetHistory.snapshot.nodes,
        edges: targetHistory.snapshot.edges,
        viewport: targetHistory.snapshot.viewport,
        settings: targetHistory.snapshot.settings,
        version: newVersion,
      });

      // Create history entry atomically with the canvas update
      await historyRepo.create({
        canvasId,
        version: newVersion,
        snapshot: {
          name: saved.name,
          description: saved.description,
          nodes: saved.nodes,
          edges: saved.edges,
          viewport: saved.viewport,
          settings: saved.settings,
        },
        changeType: CanvasChangeType.RESTORE,
        changedBy: userId,
        changeMetadata: {
          summary: `Restored from version ${version}`,
          source: 'api',
          nodesAffected: changes.nodesAdded + changes.nodesRemoved + changes.nodesModified,
          edgesAffected: changes.edgesAdded + changes.edgesRemoved,
        },
      });

      return saved;
    });

    // Clear undo/redo stacks after successful commit (Redis — cannot be inside DB txn)
    await this.undoStackService.clearCanvasStacks(canvasId);

    // #1033: Emit event for CanvasGateway to broadcast via WebSocket (decoupled)
    this.eventEmitter.emit('canvas.history.restored', {
      canvasId,
      userId,
      version: savedCanvas.version,
      restoredFromVersion: version,
      timestamp: Date.now(),
    });

    this.logger.log(
      `Canvas ${canvasId} restored to version ${version}, new version: ${savedCanvas.version}`,
    );

    return {
      success: true,
      newVersion: savedCanvas.version,
      version: savedCanvas.version, // FE RestoreResult.version alias (BE-VERSIONING-001)
      restoredFromVersion: version,
      changes,
      restoredAt: new Date().toISOString(),
    };
  }

  // ============================================================================
  // Undo/Redo Operations
  // ============================================================================

  /**
   * #765: Shared undo/redo implementation — eliminates ~70 lines of duplication.
   */
  private async applyStackOperation(
    canvasId: string,
    userId: string,
    direction: 'undo' | 'redo',
  ): Promise<UndoResultDto | RedoResultDto> {
    const isUndo = direction === 'undo';
    this.logger.debug(`${direction} operation for user ${userId} on canvas ${canvasId}`);

    await this.verifyCanvasWriteAccess(canvasId, userId);

    const canApply = isUndo
      ? await this.undoStackService.canUndo(canvasId, userId)
      : await this.undoStackService.canRedo(canvasId, userId);

    if (!canApply) {
      return {
        success: false,
        operation: null,
        newVersion: await this.getCurrentVersion(canvasId),
        canUndo: isUndo ? false : await this.undoStackService.canUndo(canvasId, userId),
        canRedo: isUndo ? await this.undoStackService.canRedo(canvasId, userId) : false,
        error: `No operations to ${direction}`,
      };
    }

    const entry = isUndo
      ? await this.undoStackService.popUndo(canvasId, userId)
      : await this.undoStackService.popRedo(canvasId, userId);

    if (!entry) {
      return {
        success: false,
        operation: null,
        newVersion: await this.getCurrentVersion(canvasId),
        canUndo: isUndo ? false : await this.undoStackService.canUndo(canvasId, userId),
        canRedo: isUndo ? await this.undoStackService.canRedo(canvasId, userId) : false,
        error: `No operations to ${direction}`,
      };
    }

    const canvas = await this.canvasRepository.findOneBy({ id: canvasId });
    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    const operationToApply = isUndo ? entry.inverseOperation : entry.operation;
    const applyResult = this.applyOperationToCanvas(canvas, operationToApply);

    if (!applyResult.success) {
      // #1063: Restore entry to the originating stack on failure so it is not lost.
      if (isUndo) {
        await this.undoStackService.pushUndo(canvasId, userId, entry);
      } else {
        await this.undoStackService.pushRedo(canvasId, userId, entry);
      }
      return {
        success: false,
        operation: null,
        newVersion: canvas.version,
        canUndo: isUndo ? true : await this.undoStackService.canUndo(canvasId, userId),
        canRedo: isUndo ? await this.undoStackService.canRedo(canvasId, userId) : true,
        error: applyResult.error,
      };
    }

    canvas.version += 1;
    await this.canvasRepository.update(canvas.id, {
      nodes: canvas.nodes,
      edges: canvas.edges,
      version: canvas.version,
    });
    await this.createHistoryEntry(canvasId, canvas, userId, direction);

    const canUndo = await this.undoStackService.canUndo(canvasId, userId);
    const canRedo = await this.undoStackService.canRedo(canvasId, userId);

    const verb = isUndo ? 'Undid' : 'Redid';
    const operationEntry: HistoryEntryDto = {
      id: entry.operation.id,
      type: entry.operation.type,
      version: entry.newVersion,
      canvasVersion: entry.newVersion,
      timestamp: entry.timestamp,
      userId,
      userName: '',
      description: entry.description || `${verb} ${entry.operation.type}`,
      createdAt: new Date(entry.timestamp).toISOString(),
      isCompressed: false,
      operationCount: 1,
    };

    this.logger.log(`${direction} successful for user ${userId} on canvas ${canvasId}`);

    return {
      success: true,
      operation: operationEntry,
      newVersion: canvas.version,
      canUndo,
      canRedo,
    };
  }

  async undo(canvasId: string, userId: string): Promise<UndoResultDto> {
    return this.applyStackOperation(canvasId, userId, 'undo');
  }

  async redo(canvasId: string, userId: string): Promise<RedoResultDto> {
    return this.applyStackOperation(canvasId, userId, 'redo');
  }

  // ============================================================================
  // Diff Operations
  // ============================================================================

  /**
   * Calculate diff between two versions
   */
  async getDiff(
    canvasId: string,
    fromVersion: number,
    toVersion: number,
    userId: string,
  ): Promise<DiffResultDto> {
    this.logger.debug(
      `Calculating diff for canvas ${canvasId} from v${fromVersion} to v${toVersion}`,
    );

    // Verify access
    await this.verifyCanvasAccess(canvasId, userId);

    // Validate version order
    if (fromVersion >= toVersion) {
      throw new BadRequestException('fromVersion must be less than toVersion');
    }

    // Get both snapshots
    const fromHistory = await this.historyRepository.findOneBy({ canvasId, version: fromVersion });
    const toHistory = await this.historyRepository.findOneBy({ canvasId, version: toVersion });

    if (!fromHistory) {
      throw new NotFoundException(`No history found for version ${fromVersion}`);
    }

    if (!toHistory) {
      throw new NotFoundException(`No history found for version ${toVersion}`);
    }

    // Calculate diffs
    const nodesDiff = this.calculateNodesDiff(fromHistory.snapshot.nodes, toHistory.snapshot.nodes);

    const edgesDiff = this.calculateEdgesDiff(fromHistory.snapshot.edges, toHistory.snapshot.edges);

    return {
      fromVersion,
      toVersion,
      nodes: nodesDiff,
      edges: edgesDiff,
      summary: {
        totalNodesChanged:
          nodesDiff.added.length + nodesDiff.removed.length + nodesDiff.modified.length,
        totalEdgesChanged:
          edgesDiff.added.length + edgesDiff.removed.length + edgesDiff.modified.length,
      },
    };
  }

  // ============================================================================
  // History Management
  // ============================================================================

  /**
   * Compress consecutive operations from the same user
   */
  async compressHistory(
    canvasId: string,
    maxAge: number = 24 * 60 * 60 * 1000, // 24 hours default
  ): Promise<number> {
    this.logger.debug(`Compressing history for canvas ${canvasId}`);

    const cutoffDate = new Date(Date.now() - maxAge);

    const oldEntries = await this.historyRepository.findOldEntriesBefore(canvasId, cutoffDate);

    if (oldEntries.length <= 1) {
      return 0;
    }

    // Keep only periodic snapshots (every 10 versions) and latest
    const versionsToKeep = new Set<number>();
    oldEntries.forEach(entry => {
      if (entry.version % 10 === 0 || entry.changeType === CanvasChangeType.RESTORE) {
        versionsToKeep.add(entry.version);
      }
    });

    // Keep the last entry before cutoff
    const lastOldEntry = oldEntries.at(-1);
    if (lastOldEntry) {
      versionsToKeep.add(lastOldEntry.version);
    }

    // Delete entries not in versionsToKeep
    const entriesToDelete = oldEntries.filter(entry => !versionsToKeep.has(entry.version));

    if (entriesToDelete.length > 0) {
      const idsToDelete = entriesToDelete.map(e => e.id);
      await this.historyRepository.deleteBy({ id: In(idsToDelete) });
    }

    this.logger.log(`Compressed ${entriesToDelete.length} history entries for canvas ${canvasId}`);

    return entriesToDelete.length;
  }

  /**
   * Create a periodic snapshot
   */
  async createSnapshot(canvasId: string, userId?: string): Promise<CanvasHistory> {
    const canvas = await this.canvasRepository.findOneBy({ id: canvasId });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    const savedHistory = await this.historyRepository.create({
      canvasId,
      version: canvas.version,
      snapshot: {
        name: canvas.name,
        description: canvas.description,
        nodes: canvas.nodes,
        edges: canvas.edges,
        viewport: canvas.viewport,
        settings: canvas.settings,
      },
      changeType: CanvasChangeType.AUTO_SAVE,
      changedBy: userId || null,
      changeMetadata: {
        summary: 'Periodic snapshot',
        source: 'api',
      },
    });

    this.logger.log(`Created snapshot for canvas ${canvasId} at version ${canvas.version}`);

    return savedHistory;
  }

  // ============================================================================
  // Helper Methods
  // ============================================================================

  /**
   * Verify user has read access to canvas
   */
  private async verifyCanvasAccess(canvasId: string, userId: string): Promise<Canvas> {
    const canvas = await this.canvasRepository.findOneBy({ id: canvasId });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    const isOwner = canvas.ownerId === userId;
    if (!isOwner && !canvas.isPublic) {
      throw new ForbiddenException('You do not have permission to access this canvas');
    }

    return canvas;
  }

  /**
   * Verify user has write access to canvas
   */
  private async verifyCanvasWriteAccess(canvasId: string, userId: string): Promise<Canvas> {
    const canvas = await this.canvasRepository.findOneBy({ id: canvasId });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    if (canvas.ownerId !== userId) {
      throw new ForbiddenException('You do not have permission to modify this canvas');
    }

    return canvas;
  }

  /**
   * Get current canvas version
   */
  private async getCurrentVersion(canvasId: string): Promise<number> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { version: true },
    });

    return canvas?.version || 0;
  }

  /**
   * Map CanvasHistory to HistoryEntryDto
   *
   * BE-VERSIONING-001 fix: Added canvasVersion + timestamp (ms) fields
   * to match FE HistoryEntry type expectations.
   */
  private mapToHistoryEntry(history: CanvasHistory): HistoryEntryDto {
    const metadata = history.changeMetadata || {};
    const createdAtMs =
      history.createdAt instanceof Date
        ? history.createdAt.getTime()
        : new Date(history.createdAt).getTime();

    return {
      id: history.id,
      type: history.changeType,
      version: history.version,
      canvasVersion: history.version, // FE HistoryEntry.canvasVersion (BE-VERSIONING-001)
      timestamp: createdAtMs, // FE HistoryEntry.timestamp as number ms (BE-VERSIONING-001)
      userId: history.changedBy || '',
      userName: history.changedByUser?.name || 'Unknown',
      description: metadata.summary || this.generateChangeDescription(history),
      createdAt:
        history.createdAt instanceof Date
          ? history.createdAt.toISOString()
          : new Date(history.createdAt).toISOString(),
      isCompressed: false, // Will implement compression tracking later
      operationCount: 1,
    };
  }

  /**
   * Generate human-readable change description
   */
  private generateChangeDescription(history: CanvasHistory): string {
    const metadata = history.changeMetadata;

    switch (history.changeType) {
      case CanvasChangeType.CREATE:
        return 'Canvas created';
      case CanvasChangeType.RESTORE:
        return `Restored from previous version`;
      case CanvasChangeType.AUTO_SAVE:
        return 'Auto-saved';
      default:
        if (metadata?.nodesAffected || metadata?.edgesAffected) {
          const parts = [];
          if (metadata.nodesAffected) {
            parts.push(`${metadata.nodesAffected} node(s)`);
          }
          if (metadata.edgesAffected) {
            parts.push(`${metadata.edgesAffected} edge(s)`);
          }
          return `Modified ${parts.join(' and ')}`;
        }
        return 'Canvas updated';
    }
  }

  /**
   * Calculate changes between current canvas and target snapshot
   */
  private calculateChanges(
    canvas: Canvas,
    snapshot: CanvasSnapshot,
  ): {
    nodesAdded: number;
    nodesRemoved: number;
    nodesModified: number;
    edgesAdded: number;
    edgesRemoved: number;
  } {
    const currentNodeIds = new Set(canvas.nodes.map(n => n.id));
    const targetNodeIds = new Set(snapshot.nodes.map(n => n.id));

    const currentEdgeIds = new Set(canvas.edges.map(e => e.id));
    const targetEdgeIds = new Set(snapshot.edges.map(e => e.id));

    // Nodes
    const nodesAdded = snapshot.nodes.filter(n => !currentNodeIds.has(n.id)).length;
    const nodesRemoved = canvas.nodes.filter(n => !targetNodeIds.has(n.id)).length;
    const nodesModified = snapshot.nodes.filter(targetNode => {
      if (!currentNodeIds.has(targetNode.id)) return false;
      const currentNode = canvas.nodes.find(n => n.id === targetNode.id);
      return !equal(currentNode, targetNode);
    }).length;

    // Edges
    const edgesAdded = snapshot.edges.filter(e => !currentEdgeIds.has(e.id)).length;
    const edgesRemoved = canvas.edges.filter(e => !targetEdgeIds.has(e.id)).length;

    return {
      nodesAdded,
      nodesRemoved,
      nodesModified,
      edgesAdded,
      edgesRemoved,
    };
  }

  /**
   * Calculate diff between two node arrays
   */
  private calculateNodesDiff(
    fromNodes: CanvasNode[],
    toNodes: CanvasNode[],
  ): {
    added: CanvasNode[];
    removed: CanvasNode[];
    modified: { id: string; changes: Record<string, { before: unknown; after: unknown }> }[];
  } {
    const fromMap = new Map(fromNodes.map(n => [n.id, n]));
    const toMap = new Map(toNodes.map(n => [n.id, n]));

    const added = toNodes.filter(n => !fromMap.has(n.id));
    const removed = fromNodes.filter(n => !toMap.has(n.id));
    const modified: { id: string; changes: Record<string, { before: unknown; after: unknown }> }[] =
      [];

    // Find modified nodes
    for (const toNode of toNodes) {
      const fromNode = fromMap.get(toNode.id);
      if (fromNode) {
        const changes: Record<string, { before: unknown; after: unknown }> = {};

        for (const key of Object.keys(toNode) as (keyof CanvasNode)[]) {
          if (!equal(fromNode[key], toNode[key])) {
            changes[key] = {
              before: fromNode[key],
              after: toNode[key],
            };
          }
        }

        if (Object.keys(changes).length > 0) {
          modified.push({ id: toNode.id, changes });
        }
      }
    }

    return { added, removed, modified };
  }

  /**
   * Calculate diff between two edge arrays
   */
  private calculateEdgesDiff(
    fromEdges: CanvasEdge[],
    toEdges: CanvasEdge[],
  ): {
    added: CanvasEdge[];
    removed: CanvasEdge[];
    modified: { id: string; changes: Record<string, { before: unknown; after: unknown }> }[];
  } {
    const fromMap = new Map(fromEdges.map(e => [e.id, e]));
    const toMap = new Map(toEdges.map(e => [e.id, e]));

    const added = toEdges.filter(e => !fromMap.has(e.id));
    const removed = fromEdges.filter(e => !toMap.has(e.id));
    const modified: { id: string; changes: Record<string, { before: unknown; after: unknown }> }[] =
      [];

    // Find modified edges
    for (const toEdge of toEdges) {
      const fromEdge = fromMap.get(toEdge.id);
      if (fromEdge) {
        const changes: Record<string, { before: unknown; after: unknown }> = {};

        for (const key of Object.keys(toEdge) as (keyof CanvasEdge)[]) {
          if (!equal(fromEdge[key], toEdge[key])) {
            changes[key] = {
              before: fromEdge[key],
              after: toEdge[key],
            };
          }
        }

        if (Object.keys(changes).length > 0) {
          modified.push({ id: toEdge.id, changes });
        }
      }
    }

    return { added, removed, modified };
  }

  /**
   * Apply an operation to canvas data (for undo/redo)
   */
  private applyOperationToCanvas(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    try {
      switch (operation.type) {
        case 'node:create':
          return this.applyNodeCreate(canvas, operation);
        case 'node:update':
          return this.applyNodeUpdate(canvas, operation);
        case 'node:delete':
          return this.applyNodeDelete(canvas, operation);
        case 'node:move':
          return this.applyNodeMove(canvas, operation);
        case 'edge:create':
          return this.applyEdgeCreate(canvas, operation);
        case 'edge:update':
          return this.applyEdgeUpdate(canvas, operation);
        case 'edge:delete':
          return this.applyEdgeDelete(canvas, operation);
        default:
          return { success: false, error: `Unknown operation type: ${operation.type}` };
      }
    } catch (error) {
      this.logger.error(`Error applying operation: ${error}`);
      return { success: false, error: 'Failed to apply operation' };
    }
  }

  private applyNodeCreate(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    if (!isCanvasNode(operation.data)) {
      return { success: false, error: 'Invalid node data' };
    }
    // Type guard verified - safe to use
    const nodeData = operation.data;
    if (canvas.nodes.some(n => n.id === nodeData.id)) {
      return { success: false, error: `Node ${nodeData.id} already exists` };
    }
    canvas.nodes.push(nodeData);
    return { success: true };
  }

  private applyNodeUpdate(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    const nodeIndex = canvas.nodes.findIndex(n => n.id === operation.target);
    if (nodeIndex === -1) {
      return { success: false, error: `Node ${operation.target} not found` };
    }
    if (!isRecord(operation.data)) {
      return { success: false, error: 'Invalid node update data' };
    }
    const existingNode = canvas.nodes[nodeIndex];
    if (!existingNode) {
      return { success: false, error: `Node ${operation.target} not found` };
    }
    canvas.nodes[nodeIndex] = { ...existingNode, ...operation.data };
    return { success: true };
  }

  private applyNodeDelete(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    const nodeIndex = canvas.nodes.findIndex(n => n.id === operation.target);
    if (nodeIndex === -1) {
      return { success: true }; // Idempotent
    }
    canvas.nodes.splice(nodeIndex, 1);
    // Remove connected edges
    canvas.edges = canvas.edges.filter(
      e => e.fromNode !== operation.target && e.toNode !== operation.target,
    );
    return { success: true };
  }

  private applyNodeMove(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    const nodeIndex = canvas.nodes.findIndex(n => n.id === operation.target);
    if (nodeIndex === -1) {
      return { success: false, error: `Node ${operation.target} not found` };
    }
    if (!isPositionData(operation.data)) {
      return { success: false, error: 'Invalid position data' };
    }
    const existingNode = canvas.nodes[nodeIndex];
    if (!existingNode) {
      return { success: false, error: `Node ${operation.target} not found` };
    }
    existingNode.x = operation.data.x;
    existingNode.y = operation.data.y;
    return { success: true };
  }

  private applyEdgeCreate(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    if (!isCanvasEdge(operation.data)) {
      return { success: false, error: 'Invalid edge data' };
    }
    // Type guard verified - safe to use
    const edgeData = operation.data;
    if (canvas.edges.some(e => e.id === edgeData.id)) {
      return { success: false, error: `Edge ${edgeData.id} already exists` };
    }
    canvas.edges.push(edgeData);
    return { success: true };
  }

  private applyEdgeUpdate(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    const edgeIndex = canvas.edges.findIndex(e => e.id === operation.target);
    if (edgeIndex === -1) {
      return { success: false, error: `Edge ${operation.target} not found` };
    }
    if (!isRecord(operation.data)) {
      return { success: false, error: 'Invalid edge update data' };
    }
    const existingEdge = canvas.edges[edgeIndex];
    if (!existingEdge) {
      return { success: false, error: `Edge ${operation.target} not found` };
    }
    canvas.edges[edgeIndex] = { ...existingEdge, ...operation.data };
    return { success: true };
  }

  private applyEdgeDelete(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    const edgeIndex = canvas.edges.findIndex(e => e.id === operation.target);
    if (edgeIndex === -1) {
      return { success: true }; // Idempotent
    }
    canvas.edges.splice(edgeIndex, 1);
    return { success: true };
  }

  /**
   * Create a history entry after operation
   */
  private async createHistoryEntry(
    canvasId: string,
    canvas: Canvas,
    userId: string,
    source: string,
  ): Promise<void> {
    await this.historyRepository.create({
      canvasId,
      version: canvas.version,
      snapshot: {
        name: canvas.name,
        description: canvas.description,
        nodes: canvas.nodes,
        edges: canvas.edges,
        viewport: canvas.viewport,
        settings: canvas.settings,
      },
      changeType: CanvasChangeType.UPDATE,
      changedBy: userId,
      changeMetadata: {
        summary: `${source} operation`,
        source: source as 'ui' | 'api' | 'collaboration' | 'ai',
      },
    });
  }
}
