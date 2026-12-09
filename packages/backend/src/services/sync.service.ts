/**
 * Sync Service
 *
 * Handles canvas synchronization logic including:
 * - Applying operations to the database
 * - Recording operation history
 * - Handling reconnection sync
 * - Managing canvas state
 */

import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Redis from 'ioredis';
import { v4 as uuidv4 } from 'uuid';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { Canvas, CanvasStatus, CanvasNode, CanvasEdge } from '../entities/canvas.entity';
import { CanvasPermissionRole } from '../entities/canvas-permission.entity';
import { CanvasHistory, CanvasChangeType } from '../entities/canvas-history.entity';
import { RedisConfigService } from '../common/config/redis.config';
import { OTService } from './ot.service';
import { Operation, OperationResult, CanvasState, SyncResult } from '../gateways/dto';
import { isCanvasNode, isCanvasEdge, isPositionData, isRecord } from '../common/guards/type-guards';
import { CacheService } from '../common/cache';
import { PermissionService } from '../modules/permission/permission.service';
import { OgImageService } from '../modules/og-image/og-image.service';

/**
 * Operation log entry stored in Redis
 */
interface OperationLogEntry {
  operation: Operation;
  userId: string;
  version: number;
  timestamp: number;
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  private readonly redis: Redis;

  // Redis key prefixes
  private readonly OPERATION_LOG_PREFIX = 'canvas:ops:';
  private readonly CANVAS_VERSION_PREFIX = 'canvas:version:';
  private readonly PENDING_OPS_PREFIX = 'canvas:pending:';

  // Configuration
  private readonly MAX_OPERATIONS_IN_MEMORY = 100; // Max ops to keep in Redis
  private readonly OPERATION_LOG_TTL = 3600; // 1 hour
  private readonly SYNC_THRESHOLD = 50; // If client is behind by more than this, send full state

  constructor(
    @InjectRepository(Canvas)
    private readonly canvasRepository: Repository<Canvas>,
    @InjectRepository(CanvasHistory)
    private readonly historyRepository: Repository<CanvasHistory>,
    private readonly redisConfigService: RedisConfigService,
    private readonly otService: OTService,
    private readonly permissionService: PermissionService,
    private readonly ogImageService: OgImageService,
    private readonly eventEmitter: EventEmitter2,
    private readonly cacheService: CacheService = undefined as unknown as CacheService,
  ) {
    this.redis = this.redisConfigService.getClient();
  }

  // ============================================================================
  // Canvas State
  // ============================================================================

  /**
   * Get current canvas state
   */
  async getCanvasState(canvasId: string): Promise<CanvasState> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    // Get version from Redis (more up-to-date than DB)
    const version = canvas.version;

    return {
      canvasId: canvas.id,
      name: canvas.name,
      nodes: canvas.nodes,
      edges: canvas.edges,
      viewport: canvas.viewport,
      version,
      updatedAt: canvas.updatedAt.getTime(),
    };
  }

  /**
   * Check if user has access to canvas
   * #1075: RBAC check — owner OR public OR shared (VIEWER role or above)
   */
  async checkCanvasAccess(canvasId: string, userId: string): Promise<Pick<Canvas, 'id' | 'ownerId' | 'status' | 'isPublic'>> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: { id: true, ownerId: true, status: true, isPublic: true },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    // Owner always has access
    if (canvas.ownerId === userId) {
      return canvas;
    }

    if (canvas.status === CanvasStatus.DELETED) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    // Public canvases are readable by anyone
    if (canvas.isPublic) {
      return canvas;
    }

    // #1075: Check RBAC — any explicit share (VIEWER or above) grants access
    const hasPermission = await this.permissionService.checkCanvasPermission(
      userId,
      canvasId,
      CanvasPermissionRole.VIEWER,
    );

    if (!hasPermission) {
      throw new ForbiddenException('You do not have permission to access this canvas');
    }

    return canvas;
  }

  /**
   * Check if user can modify canvas (owner or RBAC EDITOR+)
   */
  async checkCanvasWriteAccess(canvasId: string, userId: string): Promise<Canvas> {
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    // Owner always has write access
    if (canvas.ownerId === userId) {
      return canvas;
    }

    if (canvas.status === CanvasStatus.DELETED) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    // Check RBAC: EDITOR role or above grants write access
    const hasEditPermission = await this.permissionService.checkCanvasPermission(
      userId,
      canvasId,
      CanvasPermissionRole.EDITOR,
    );

    if (!hasEditPermission) {
      throw new ForbiddenException('You do not have permission to modify this canvas');
    }

    return canvas;
  }

  // ============================================================================
  // Operation Application
  // ============================================================================

  /**
   * Apply an operation to the canvas
   */
  async applyOperation(
    canvasId: string,
    userId: string,
    operation: Operation,
    clientVersion: number,
    nonce?: string,
  ): Promise<OperationResult> {
    // Nonce-based deduplication: 같은 operation이 네트워크 재전송으로 중복 도착하면 무시
    // redis.set(..., 'NX')는 키가 없을 때(= 최초 처리)만 'OK'를 반환하고,
    // 키가 이미 존재하면(= 중복) null을 반환한다.
    if (nonce) {
      const dedupeKey = `processed:op:${nonce}`;
      const setResult = await this.redis.set(dedupeKey, '1', 'EX', 60, 'NX');
      if (setResult === null) {
        // null → 이미 처리된 nonce(중복 수신) → 무시하고 성공으로 응답
        this.logger.debug(`Duplicate operation detected (nonce: ${nonce}), skipping`);
        const currentVersion = await this.getCurrentVersion(canvasId);
        return { success: true, operation, version: currentVersion };
      }
    }

    // Validate operation
    const validation = this.otService.validateOperation(operation);
    if (!validation.valid) {
      return {
        success: false,
        operation,
        version: clientVersion,
        error: validation.error,
      };
    }

    // Get canvas with lock (using Redis for distributed lock)
    const lockKey = `lock:canvas:${canvasId}`;
    const lockId = uuidv4();
    const acquired = await this.acquireLock(lockKey, lockId);

    if (!acquired) {
      return {
        success: false,
        operation,
        version: clientVersion,
        error: 'Canvas is being modified by another user, please retry',
      };
    }

    try {
      // #81: Single canvas load inside lock — eliminates redundant DB queries
      const canvas = await this.canvasRepository.findOne({ where: { id: canvasId } });
      if (!canvas) {
        throw new NotFoundException(`Canvas ${canvasId} not found`);
      }

      await this.checkCanvasWriteAccess(canvasId, userId);
      // The database version is authoritative across HTTP and WS.
      const currentVersion = canvas.version;
      if (clientVersion !== currentVersion) {
        return { success: false, operation, version: currentVersion, error: 'Version conflict: refresh and preserve local changes before retrying' };
      }

      // Get pending operations since client's version
      const pendingOps = await this.getOperationsSince(canvasId, clientVersion);

      const transformResult = this.otService.transform(
        operation,
        pendingOps.map(op => op.operation),
      );

      if (transformResult.discarded) {
        const conflictingOp = pendingOps.find(entry => {
          const conflict = this.otService.detectConflict(operation, entry.operation);
          return conflict.hasConflict;
        });

        return {
          success: false,
          operation,
          version: currentVersion,
          error: transformResult.reason || 'Operation was discarded due to conflict',
          conflictingOperation: conflictingOp?.operation,
        };
      }

      const transformedOperation = transformResult.operation;
      const wasTransformed = transformResult.transformed;

      const applyResult = this.applyOperationToCanvas(canvas, transformedOperation);
      if (!applyResult.success) {
        return {
          success: false,
          operation: transformedOperation,
          version: currentVersion,
          error: applyResult.error,
        };
      }

      // Increment version
      const newVersion = currentVersion + 1;
      canvas.version = newVersion;

      // Save to database
      const saved = await this.canvasRepository.createQueryBuilder().update(Canvas)
        .set({ nodes: canvas.nodes, edges: canvas.edges, name: canvas.name, description: canvas.description,
          viewport: canvas.viewport, settings: canvas.settings, version: newVersion })
        .where('id = :id AND version = :expected', { id: canvasId, expected: currentVersion }).execute();
      if (saved.affected !== 1) {
        return { success: false, operation, version: currentVersion, error: 'Version conflict: local changes must be preserved and reapplied' };
      }
      await this.cacheService?.invalidateCanvas(canvasId, userId);
      this.eventEmitter.emit('canvas.committed', { canvasId, userId });

      // Update Redis version
      await this.redis.set(`${this.CANVAS_VERSION_PREFIX}${canvasId}`, newVersion.toString());

      // Record operation in log
      await this.recordOperation(canvasId, userId, transformedOperation, newVersion);

      // #1164: Emit event so history.listener.ts can create a canvas_history entry
      // Fire-and-forget — history sync must not block the operation response
      this.eventEmitter.emit('operation.applied', {
        canvasId,
        userId,
        operationId: transformedOperation.id,
        operationType: transformedOperation.type,
        version: newVersion,
      });

      // Debounced OG thumbnail regeneration
      this.ogImageService.scheduleRegeneration(canvasId);

      this.logger.debug(
        `Operation ${operation.id} applied to canvas ${canvasId}, new version: ${newVersion}`,
      );

      return {
        success: true,
        operation: transformedOperation,
        version: newVersion,
        wasTransformed,
      };
    } finally {
      // Release lock
      await this.releaseLock(lockKey, lockId);
    }
  }

  /**
   * Apply operation to canvas data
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

        case 'canvas:update':
          return this.applyCanvasUpdate(canvas, operation);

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

    // Type guard확인 후 변수에 할당
    const nodeData: CanvasNode = operation.data;

    // Check for duplicate ID
    if (canvas.nodes.some(n => n.id === nodeData.id)) {
      return { success: false, error: `Node with ID ${nodeData.id} already exists` };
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
      // Node already deleted - idempotent
      return { success: true };
    }

    canvas.nodes.splice(nodeIndex, 1);

    // Also remove any edges connected to this node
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

    // Type guard 확인 후 변수에 할당
    const edgeData: CanvasEdge = operation.data;

    // Check for duplicate ID
    if (canvas.edges.some(e => e.id === edgeData.id)) {
      return { success: false, error: `Edge with ID ${edgeData.id} already exists` };
    }

    // Validate that referenced nodes exist
    const fromNodeExists = canvas.nodes.some(n => n.id === edgeData.fromNode);
    const toNodeExists = canvas.nodes.some(n => n.id === edgeData.toNode);

    if (!fromNodeExists || !toNodeExists) {
      return { success: false, error: 'Edge references non-existent node(s)' };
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
      // Edge already deleted - idempotent
      return { success: true };
    }

    canvas.edges.splice(edgeIndex, 1);
    return { success: true };
  }

  private applyCanvasUpdate(
    canvas: Canvas,
    operation: Operation,
  ): { success: boolean; error?: string } {
    if (!isRecord(operation.data)) {
      return { success: false, error: 'Invalid canvas update data' };
    }

    if (operation.data.name !== undefined && typeof operation.data.name === 'string') {
      canvas.name = operation.data.name;
    }
    if (
      operation.data.description !== undefined &&
      typeof operation.data.description === 'string'
    ) {
      canvas.description = operation.data.description;
    }
    if (operation.data.viewport !== undefined && isRecord(operation.data.viewport)) {
      canvas.viewport = { ...canvas.viewport, ...operation.data.viewport };
    }
    if (operation.data.settings !== undefined && isRecord(operation.data.settings)) {
      canvas.settings = { ...canvas.settings, ...operation.data.settings };
    }

    return { success: true };
  }

  // ============================================================================
  // Operation History
  // ============================================================================

  /**
   * Record operation in Redis log
   */
  private async recordOperation(
    canvasId: string,
    userId: string,
    operation: Operation,
    version: number,
  ): Promise<void> {
    const entry: OperationLogEntry = {
      operation,
      userId,
      version,
      timestamp: Date.now(),
    };

    const key = `${this.OPERATION_LOG_PREFIX}${canvasId}`;

    // Add to sorted set with version as score
    await this.redis.zadd(key, version, JSON.stringify(entry));

    // Trim old operations
    const count = await this.redis.zcard(key);
    if (count > this.MAX_OPERATIONS_IN_MEMORY) {
      await this.redis.zremrangebyrank(key, 0, count - this.MAX_OPERATIONS_IN_MEMORY - 1);
    }

    // Set TTL
    await this.redis.expire(key, this.OPERATION_LOG_TTL);
  }

  /**
   * Get operations since a specific version
   */
  async getOperationsSince(canvasId: string, version: number): Promise<OperationLogEntry[]> {
    const key = `${this.OPERATION_LOG_PREFIX}${canvasId}`;

    // Get operations with score > version
    const entries = await this.redis.zrangebyscore(key, `(${version}`, '+inf');

    // Type assertion is safe - Redis data was stored as OperationLogEntry
    return entries.map(entry => JSON.parse(entry) as OperationLogEntry);
  }

  /**
   * Get current canvas version from Redis (or DB as fallback)
   * #431: Made public so the gateway can detect version drift before OT transform.
   */
  async getCurrentVersion(canvasId: string): Promise<number> {
    // Fallback to DB
    const canvas = await this.canvasRepository.findOne({
      where: { id: canvasId },
      select: ['version'],
    });

    if (!canvas) {
      throw new NotFoundException(`Canvas ${canvasId} not found`);
    }

    // Cache in Redis
    await this.redis.set(`${this.CANVAS_VERSION_PREFIX}${canvasId}`, canvas.version.toString());

    return canvas.version;
  }

  // ============================================================================
  // Sync
  // ============================================================================

  /**
   * Sync client to current state
   */
  async syncClient(canvasId: string, clientVersion: number): Promise<SyncResult> {
    const currentVersion = await this.getCurrentVersion(canvasId);

    // Client is up to date
    if (clientVersion >= currentVersion) {
      return {
        needsFullState: false,
        operations: [],
        currentVersion,
      };
    }

    // Get operations since client's version
    const operations = await this.getOperationsSince(canvasId, clientVersion);

    // If too many operations or client is too far behind, send full state
    if (operations.length > this.SYNC_THRESHOLD || clientVersion === 0) {
      const state = await this.getCanvasState(canvasId);
      return {
        needsFullState: true,
        state,
        currentVersion,
      };
    }

    return {
      needsFullState: false,
      operations: operations.map(entry => entry.operation),
      currentVersion,
    };
  }

  /**
   * Save canvas history snapshot
   */
  async saveHistorySnapshot(
    canvasId: string,
    userId: string,
    changeType: CanvasChangeType = CanvasChangeType.UPDATE,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    const canvas = await this.canvasRepository.findOne({ where: { id: canvasId } });
    if (!canvas) return;

    const history = this.historyRepository.create({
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
      changeType,
      changedBy: userId,
      changeMetadata: metadata || null,
    });

    await this.historyRepository.save(history);

    this.logger.debug(`History snapshot saved for canvas ${canvasId}, version ${canvas.version}`);
  }

  // ============================================================================
  // Distributed Lock
  // ============================================================================

  /**
   * Acquire a distributed lock
   */
  private async acquireLock(key: string, lockId: string, ttlMs = 5000): Promise<boolean> {
    const result = await this.redis.set(key, lockId, 'PX', ttlMs, 'NX');
    return result === 'OK';
  }

  /**
   * Release a distributed lock
   */
  private async releaseLock(key: string, lockId: string): Promise<void> {
    // Use Lua script to ensure we only delete our own lock
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    await this.redis.eval(script, 1, key, lockId);
  }
}
