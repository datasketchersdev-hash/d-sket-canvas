/**
 * Operational Transformation (OT) Service
 *
 * Handles conflict detection and resolution for concurrent canvas operations.
 * Implements a simplified OT algorithm suitable for canvas node/edge operations.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Operation, OperationType } from '../gateways/dto';
import { isRecord, isEdgeConnectionData } from '../common/guards/type-guards';

/**
 * Conflict type between operations
 */
export enum ConflictType {
  NONE = 'none',
  POSITION = 'position', // Same node moved to different positions
  CONTENT = 'content', // Same node content modified differently
  DELETE_VS_UPDATE = 'delete_vs_update', // One deletes, one updates
  CONCURRENT_CREATE = 'concurrent_create', // Same ID created twice
}

/**
 * Conflict detection result
 */
export interface ConflictResult {
  hasConflict: boolean;
  type: ConflictType;
  description?: string;
}

/**
 * Transform result
 */
export interface TransformResult {
  operation: Operation;
  transformed: boolean;
  discarded: boolean;
  reason?: string | undefined;
}

@Injectable()
export class OTService {
  private readonly logger = new Logger(OTService.name);

  /**
   * Transform an operation against a list of concurrent operations
   * Returns the transformed operation (or null if operation should be discarded)
   */
  transform(operation: Operation, concurrentOps: Operation[]): TransformResult {
    let currentOp = { ...operation };
    let transformed = false;
    let discarded = false;
    let reason: string | undefined;

    for (const concurrentOp of concurrentOps) {
      // Skip if same operation (by ID)
      if (currentOp.id === concurrentOp.id) {
        continue;
      }

      const conflict = this.detectConflict(currentOp, concurrentOp);

      if (conflict.hasConflict) {
        this.logger.debug(
          `Conflict detected: ${conflict.type} between ${currentOp.id} and ${concurrentOp.id}`,
        );

        const result = this.resolveConflict(currentOp, concurrentOp, conflict);

        if (result === null) {
          // Operation should be discarded
          discarded = true;
          reason = `Discarded due to ${conflict.type} conflict with operation ${concurrentOp.id}`;
          break;
        }

        if (result !== currentOp) {
          currentOp = result;
          transformed = true;
        }
      }
    }

    return {
      operation: currentOp,
      transformed,
      discarded,
      reason,
    };
  }

  /**
   * Detect if two operations conflict
   */
  detectConflict(op1: Operation, op2: Operation): ConflictResult {
    // Operations on different targets don't conflict (except edge operations involving a deleted node)
    if (op1.target !== op2.target) {
      // Check if edge operation involves a node being deleted
      if (this.isEdgeAffectedByNodeDelete(op1, op2) || this.isEdgeAffectedByNodeDelete(op2, op1)) {
        return {
          hasConflict: true,
          type: ConflictType.DELETE_VS_UPDATE,
          description: 'Edge references a node being deleted',
        };
      }
      return { hasConflict: false, type: ConflictType.NONE };
    }

    // Same target - check operation types
    const op1IsDelete = this.isDeleteOperation(op1.type);
    const op2IsDelete = this.isDeleteOperation(op2.type);

    // Delete vs any other operation
    if (op1IsDelete !== op2IsDelete) {
      return {
        hasConflict: true,
        type: ConflictType.DELETE_VS_UPDATE,
        description: 'One operation deletes, the other updates',
      };
    }

    // Both delete - no conflict (idempotent)
    if (op1IsDelete && op2IsDelete) {
      return { hasConflict: false, type: ConflictType.NONE };
    }

    // Both create with same ID
    if (op1.type.endsWith(':create') && op2.type.endsWith(':create')) {
      return {
        hasConflict: true,
        type: ConflictType.CONCURRENT_CREATE,
        description: 'Same element ID created concurrently',
      };
    }

    // Position conflict (move operations)
    if (op1.type === 'node:move' && op2.type === 'node:move') {
      return {
        hasConflict: true,
        type: ConflictType.POSITION,
        description: 'Same node moved to different positions',
      };
    }

    // Content conflict (update operations on same target)
    if (op1.type.endsWith(':update') && op2.type.endsWith(':update')) {
      if (!isRecord(op1.data) || !isRecord(op2.data)) {
        return { hasConflict: false, type: ConflictType.NONE };
      }

      // Check if they modify the same fields
      const keys1 = Object.keys(op1.data);
      const keys2 = Object.keys(op2.data);
      const overlappingKeys = keys1.filter(k => keys2.includes(k));

      if (overlappingKeys.length > 0) {
        return {
          hasConflict: true,
          type: ConflictType.CONTENT,
          description: `Conflicting updates on fields: ${overlappingKeys.join(', ')}`,
        };
      }
    }

    return { hasConflict: false, type: ConflictType.NONE };
  }

  /**
   * Resolve a conflict between two operations
   * Returns the transformed operation, or null if the operation should be discarded
   */
  resolveConflict(
    incomingOp: Operation,
    existingOp: Operation,
    conflict: ConflictResult,
  ): Operation | null {
    switch (conflict.type) {
      case ConflictType.DELETE_VS_UPDATE:
        return this.resolveDeleteVsUpdate(incomingOp, existingOp);

      case ConflictType.POSITION:
        return this.resolvePositionConflict(incomingOp, existingOp);

      case ConflictType.CONTENT:
        return this.resolveContentConflict(incomingOp, existingOp);

      case ConflictType.CONCURRENT_CREATE:
        return this.resolveConcurrentCreate(incomingOp, existingOp);

      default:
        return incomingOp;
    }
  }

  /**
   * Resolve delete vs update conflict
   * Strategy: Delete wins - discard the update operation
   */
  private resolveDeleteVsUpdate(incomingOp: Operation, existingOp: Operation): Operation | null {
    const incomingIsDelete = this.isDeleteOperation(incomingOp.type);
    const existingIsDelete = this.isDeleteOperation(existingOp.type);

    // If existing operation is delete, discard incoming update
    if (existingIsDelete && !incomingIsDelete) {
      this.logger.debug(`Discarding ${incomingOp.type} because target was deleted`);
      return null;
    }

    // If incoming is delete, it takes precedence
    if (incomingIsDelete) {
      return incomingOp;
    }

    // Check for edge operations affected by node deletion
    if (this.isEdgeOperation(incomingOp.type) && isEdgeConnectionData(incomingOp.data)) {
      const deletedNodeId = existingOp.target;

      if (incomingOp.data.fromNode === deletedNodeId || incomingOp.data.toNode === deletedNodeId) {
        this.logger.debug(`Discarding edge operation because referenced node was deleted`);
        return null;
      }
    }

    return incomingOp;
  }

  /**
   * Resolve position conflict
   * Strategy: Last write wins (based on timestamp)
   */
  private resolvePositionConflict(incomingOp: Operation, existingOp: Operation): Operation {
    // Last write wins based on timestamp
    if (incomingOp.timestamp > existingOp.timestamp) {
      return incomingOp;
    }

    // If same timestamp, use operation ID as tiebreaker (deterministic)
    if (incomingOp.timestamp === existingOp.timestamp) {
      return incomingOp.id > existingOp.id ? incomingOp : existingOp;
    }

    // Existing operation wins - transform incoming to no-op or discard
    this.logger.debug(`Position conflict resolved: existing operation wins (earlier timestamp)`);
    return incomingOp; // Return unchanged, but it will be effectively a no-op
  }

  /**
   * Resolve content conflict
   * Strategy: Merge non-conflicting fields, last write wins for conflicting fields
   */
  private resolveContentConflict(incomingOp: Operation, existingOp: Operation): Operation {
    if (!isRecord(incomingOp.data) || !isRecord(existingOp.data)) {
      // If data is not record type, just return incoming operation
      return incomingOp;
    }

    const mergedData: Record<string, unknown> = {};

    // Start with existing data
    for (const [key, value] of Object.entries(existingOp.data)) {
      mergedData[key] = value;
    }

    // Apply incoming data (last write wins for conflicting fields)
    for (const [key, value] of Object.entries(incomingOp.data)) {
      if (key in mergedData) {
        // Conflicting field - last write wins
        if (incomingOp.timestamp >= existingOp.timestamp) {
          mergedData[key] = value;
        }
        // Otherwise keep existing value
      } else {
        // Non-conflicting field - always apply
        mergedData[key] = value;
      }
    }

    return {
      ...incomingOp,
      data: mergedData,
    };
  }

  /**
   * Resolve concurrent create conflict
   * Strategy: First created wins (based on timestamp), second gets new ID
   */
  private resolveConcurrentCreate(incomingOp: Operation, existingOp: Operation): Operation | null {
    // If existing operation has earlier timestamp, incoming should be discarded
    // (client should retry with new ID)
    if (existingOp.timestamp < incomingOp.timestamp) {
      this.logger.debug(`Concurrent create conflict: existing wins, incoming should retry`);
      return null;
    }

    // If same timestamp, use operation ID as tiebreaker
    if (existingOp.timestamp === incomingOp.timestamp && existingOp.id < incomingOp.id) {
      return null;
    }

    // Incoming wins
    return incomingOp;
  }

  /**
   * Check if operation type is a delete operation
   */
  private isDeleteOperation(type: OperationType): boolean {
    return type === 'node:delete' || type === 'edge:delete';
  }

  /**
   * Check if operation type is an edge operation
   */
  private isEdgeOperation(type: OperationType): boolean {
    return type.startsWith('edge:');
  }

  /**
   * Check if an edge operation is affected by a node delete operation
   */
  private isEdgeAffectedByNodeDelete(edgeOp: Operation, deleteOp: Operation): boolean {
    if (!this.isEdgeOperation(edgeOp.type) || deleteOp.type !== 'node:delete') {
      return false;
    }

    if (!isEdgeConnectionData(edgeOp.data)) {
      return false;
    }

    const deletedNodeId = deleteOp.target;
    return edgeOp.data.fromNode === deletedNodeId || edgeOp.data.toNode === deletedNodeId;
  }

  /**
   * Validate operation data structure
   */
  validateOperation(operation: Operation): { valid: boolean; error?: string } {
    if (!operation.id) {
      return { valid: false, error: 'Operation must have an ID' };
    }

    if (!operation.type) {
      return { valid: false, error: 'Operation must have a type' };
    }

    if (!operation.target && !operation.type.endsWith(':create')) {
      return { valid: false, error: 'Operation must have a target (except for create operations)' };
    }

    if (operation.data === undefined) {
      return { valid: false, error: 'Operation must have data' };
    }

    if (typeof operation.timestamp !== 'number') {
      return { valid: false, error: 'Operation must have a numeric timestamp' };
    }

    return { valid: true };
  }

  /**
   * Generate a unique operation ID
   */
  generateOperationId(): string {
    return `op_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
  }
}
